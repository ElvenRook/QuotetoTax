import "server-only";

import nodemailer, { type Transporter } from "nodemailer";
import { env, isEmailConfigured } from "@/lib/env";
import { escapeHtml } from "@/lib/email-templates";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";

// ----------------------------------------------------------------------------
// Transport abstraction — SMTP (any provider) or HTTP API (Resend)
// ----------------------------------------------------------------------------

export interface EmailAttachment {
  filename: string;
  content: Buffer;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
}

export interface SendEmailResult {
  providerMessageId: string | null;
}

export interface EmailTransport {
  /** Provider name stored on EmailRecord — "smtp" | "resend" | "e2e-stub". */
  readonly name: string;
  send(message: EmailMessage): Promise<SendEmailResult>;
}

let cached: EmailTransport | null = null;
let cachedProvider = "";

/** Build the active transport for the configured EMAIL_PROVIDER, or null when
 *  that provider is not configured. Cached per provider so a re-read picks up
 *  the current env without leaking stale credentials across config changes. */
export function buildTransport(provider: string = env.emailProvider): EmailTransport | null {
  const base =
    provider === "e2e" ? e2eStubTransport() : provider === "resend" ? resendTransport() : smtpTransport();
  // Single choke point: every outbound email (auth, quotes, invoices,
  // reminders, receipts) carries the copyright footer in its text body —
  // the HTML part is derived from the same text via textToHtml().
  return base ? withCopyrightFooter(base) : null;
}

/** Appends the copyright footer to an email body (plain text; the HTML
 *  rendition picks it up automatically through textToHtml). */
export function appendCopyrightFooter(text: string): string {
  return `${text.replace(/\s+$/, "")}\n\n—\n${COPYRIGHT_NOTICE}`;
}

/** Wraps a transport so every message it sends carries the footer. */
function withCopyrightFooter(transport: EmailTransport): EmailTransport {
  return {
    name: transport.name,
    send: (message) => transport.send({ ...message, text: appendCopyrightFooter(message.text) }),
  };
}

export function getTransport(): EmailTransport | null {
  const provider = env.emailProvider;
  if (cached && cachedProvider === provider) return cached;
  cachedProvider = provider;
  cached = buildTransport(provider);
  return cached;
}

/** SMTP transport — nodemailer against any SMTP host (Gmail, Outlook, iCloud,
 *  Zoho, generic). Requires EMAIL_USER / EMAIL_PASS. */
function smtpTransport(): EmailTransport | null {
  if (!env.emailUser || !env.emailPass) return null;
  const useSecure = env.emailPort === 465;
  const nodemailerTransport: Transporter = nodemailer.createTransport({
    host: env.emailHost,
    port: env.emailPort,
    secure: useSecure,
    requireTLS: !useSecure, // enforce STARTTLS on port 587
    auth: { user: env.emailUser, pass: env.emailPass },
    connectionTimeout: 30_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    tls: {
      // Certificate validation stays ON unless explicitly disabled (audit
      // S-05). Set SMTP_INSECURE_TLS=true only for dev/self-hosted relays
      // with invalid certs — never for production SMTP.
      rejectUnauthorized: env.smtpInsecureTls,
    },
  });
  return {
    name: "smtp",
    async send(message) {
      try {
        const sent = await nodemailerTransport.sendMail({
          from: env.emailFrom || env.emailUser,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: textToHtml(message.text),
          attachments: message.attachments,
        });
        return { providerMessageId: sent.messageId ?? null };
      } catch (e) {
        // ERR_INVALID_STATE means the pooled connection was destroyed by the
        // server.  Verify the connection so the pool creates a fresh one on
        // the next attempt instead of reusing the dead socket.
        const code = (e as { code?: string }).code;
        if (code === "ERR_INVALID_STATE") {
          try { await nodemailerTransport.verify(); } catch { /* best-effort */ }
        }
        throw e;
      }
    },
  };
}

/** Test-only transport (EMAIL_PROVIDER=e2e): reports as configured and
 *  "sends" without any network I/O — used by Playwright so signup/resend
 *  flows see email as configured while nothing can leave the machine.
 *  Never the default; production must never set EMAIL_PROVIDER=e2e. */
function e2eStubTransport(): EmailTransport {
  return {
    name: "e2e-stub",
    async send(message) {
      console.log(`[email e2e-stub] to=${message.to} subject=${message.subject}`);
      return { providerMessageId: `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
    },
  };
}

/** Resend transport — HTTP API (any OpenAI-style key works the same way as
 *  BREVO/Postmark would). Requires RESEND_API_KEY + EMAIL_FROM (a sender on a
 *  verified Resend domain). No SDK dependency — plain fetch. */
function resendTransport(): EmailTransport | null {
  if (!env.resendApiKey || !env.emailFrom) return null;
  return {
    name: "resend",
    async send(message) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.emailFrom,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: textToHtml(message.text),
          attachments:
            message.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })) ?? [],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const err = new Error(`Resend API error ${res.status}: ${body.slice(0, 300)}`);
        (err as { status?: number }).status = res.status;
        throw err;
      }
      const data = (await res.json().catch(() => null)) as { id?: string } | null;
      return { providerMessageId: data?.id ?? null };
    },
  };
}

// ----------------------------------------------------------------------------
// Plain-text → HTML with clickable links (used by both transports)
// ----------------------------------------------------------------------------

const URL_RE = /https?:\/\/[^\s<>)\]]+/g;

const SAFE_URL_RE = /^https?:\/\/[^\s<>"']+/;

/** Escape HTML special chars (including quotes), convert newlines, and auto-link only safe http(s) URLs. */
export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const linked = escaped.replace(URL_RE, (url) => {
    const decoded = url.replace(/&amp;/g, "&");
    const safeUrl = decoded.replace(/&quot;/g, "%22").replace(/&#39;/g, "%27");
    if (!SAFE_URL_RE.test(safeUrl)) return url;
    return `<a href="${escapeHtml(safeUrl)}">${escapeHtml(safeUrl)}</a>`;
  });
  return linked.replace(/\n/g, "<br>");
}

// ----------------------------------------------------------------------------
// Resilience — circuit breaker + retry classification
// ----------------------------------------------------------------------------

/**
 * Fail-fast guard for mail outages: after 3 consecutive failed sends the
 * breaker opens for 30s, so a down provider turns into an instant error
 * instead of a 10–30s hang per click. In-memory per process — single instance.
 */
export const emailBreaker = new CircuitBreaker({ threshold: 3, cooldownMs: 30_000 });

/** Human-readable failure message: outage vs configuration. */
export function emailFailureMessage(e: unknown): string {
  if (e instanceof CircuitOpenError) {
    return "Email service is temporarily unavailable. Please try again in a few minutes.";
  }
  const status = (e as { status?: number }).status ?? (e as { responseCode?: number }).responseCode;
  if (typeof status === "number" && status >= 400 && status < 500 && status !== 429) {
    return "Failed to send email. Check the email provider credentials and sender address.";
  }
  return "Failed to send email. Check the email provider credentials and recipient address.";
}

/** Transient failures worth one retry: socket/network errors, SMTP 4xx replies
 *  (421/450/451/452), HTTP 429 and 5xx. Auth (SMTP 5xx / HTTP 4xx except 429)
 *  and permanent errors are not retried. */
export function emailRetryable(e: unknown): boolean {
  if (!(e instanceof Error)) return true;
  const code = (e as { code?: string }).code;
  if (
    typeof code === "string" &&
    ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS"].includes(code)
  ) {
    return true;
  }
  // fetch network failures surface as TypeError with cause.code (ECONNREFUSED…)
  const causeCode = (e as { cause?: { code?: string } }).cause?.code;
  if (
    typeof causeCode === "string" &&
    ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(causeCode)
  ) {
    return true;
  }
  const responseCode = (e as { responseCode?: number }).responseCode;
  if (typeof responseCode === "number") return responseCode >= 400 && responseCode < 500;
  const status = (e as { status?: number }).status;
  if (typeof status === "number") return status === 429 || status >= 500;
  return false;
}

// ----------------------------------------------------------------------------
// Status — read-only provider info for settings page
// ----------------------------------------------------------------------------

/** Read-only status for the settings page — what provider is configured. */
export function emailStatus(): { configured: boolean; provider: string; host: string; from: string } {
  if (!isEmailConfigured()) {
    return { configured: false, provider: env.emailProvider, host: "", from: "" };
  }
  return {
    configured: true,
    provider: env.emailProvider,
    host: env.emailProvider === "resend" ? "api.resend.com" : env.emailProvider === "e2e" ? "e2e-stub" : env.emailHost,
    from: env.emailFrom || "",
  };
}
