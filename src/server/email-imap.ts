import "server-only";

import nodemailer from "nodemailer";
import { ImapFlow, type ListResponse } from "imapflow";

import { isInstallerManaged } from "@/lib/env";
import type { EmailAttachment, EmailMessage } from "@/server/email-transport";
import { resolveMailHost } from "@/server/network-guard";

// ---------------------------------------------------------------------------
// IMAP: credential verification + "save a copy in Sent"
// ---------------------------------------------------------------------------
//
// IMAP is optional. When enabled it gives the settings UI a real connection
// test (SMTP alone only proves the outbound relay accepts us) and can append
// every sent quote/invoice to the user's own Sent folder, which SMTP cannot do.

export interface ImapConnectionConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

export interface ImapVerification {
  sentMailbox: string | null;
}

const SENT_NAMES = /^(sent|sent items|sent mail|sent messages|inbox\.sent|\[gmail\]\/sent mail)$/i;

/** Pick the Sent mailbox from a LIST response: \Sent special-use first, then
 *  the common provider names. */
export function findSentMailbox(mailboxes: ListResponse[]): string | null {
  const special = mailboxes.find((box) => String(box.specialUse ?? "").toLowerCase() === "\\sent");
  if (special) return special.path;
  const named = mailboxes.find((box) => SENT_NAMES.test(box.path));
  if (named) return named.path;
  // Gmail exposes "[Gmail]/Sent Mail" with the \Sent flag, but some servers
  // only advertise the flag on a parent. Try a contains match last.
  const loose = mailboxes.find((box) => /sent/i.test(box.path) && box.path !== "INBOX");
  return loose?.path ?? null;
}

async function connect(config: ImapConnectionConfig, options: { verifyOnly: boolean }) {
  const resolved = await resolveMailHost(config.host, { allowPrivate: isInstallerManaged() });
  return new ImapFlow({
    host: resolved.address,
    port: config.port,
    secure: config.secure,
    // Connect to the validated address but keep certificate/SNI identity tied
    // to the provider's host name.
    servername: resolved.host,
    auth: { user: config.user, pass: config.pass },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    verifyOnly: options.verifyOnly,
    includeMailboxes: options.verifyOnly,
  });
}

/**
 * Connect, authenticate and (when requested) list mailboxes. Throws a plain
 * Error with the provider's message on failure — routes map it to a 400.
 */
export async function verifyImapConnection(config: ImapConnectionConfig): Promise<ImapVerification> {
  const client = await connect(config, { verifyOnly: true });
  try {
    await client.connect();
    const mailboxes = (client.mailboxList ?? []) as ListResponse[];
    return { sentMailbox: findSentMailbox(mailboxes) };
  } finally {
    await client.logout().catch(() => {});
  }
}

export interface SentCopyInput extends EmailMessage {
  from: string;
  replyTo?: string | null;
}

/**
 * Append a copy of an already-sent message to the mailbox's Sent folder.
 * Best-effort: callers log failures, they must not fail the send.
 */
export async function appendSentCopy(
  config: ImapConnectionConfig,
  message: SentCopyInput,
): Promise<{ mailbox: string }> {
  const client = await connect(config, { verifyOnly: false });
  try {
    await client.connect();
    const mailboxes = await client.list();
    const mailbox = findSentMailbox(mailboxes);
    if (!mailbox) throw new Error("No Sent folder was found on the mail server.");

    // Compose the same MIME message the SMTP transport sends. `html` is only
    // present when the sender supplied one; otherwise the text is rendered to
    // HTML the same way `textToHtml` does for outbound mail.
    const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
    const composed = await composer.sendMail({
      from: message.from,
      replyTo: message.replyTo ?? undefined,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments?.map((attachment: EmailAttachment) => ({
        filename: attachment.filename,
        content: attachment.content,
        contentType: attachment.contentType,
        cid: attachment.cid,
        contentDisposition: attachment.cid ? "inline" : "attachment",
      })),
    });
    const raw = (composed as { message?: Buffer }).message;
    if (!raw) throw new Error("Could not build the message copy.");

    await client.append(mailbox, raw, ["\\Seen"]);
    return { mailbox };
  } finally {
    await client.logout().catch(() => {});
  }
}

/** Human-readable IMAP failure for the settings UI (no credentials echoed). */
export function imapFailureMessage(error: unknown): string {
  const err = error as { authenticationFailed?: boolean; responseText?: string; message?: string };
  if (err?.authenticationFailed) return "The mail server rejected the username or password.";
  const text = err?.responseText || err?.message || "Could not connect to the mail server.";
  return String(text).slice(0, 300);
}
