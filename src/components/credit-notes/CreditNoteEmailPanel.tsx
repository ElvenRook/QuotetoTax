"use client";

import { useState } from "react";
import { Send, MailCheck, MessageCircle, Link2, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ButtonTooltip } from "@/components/ui/Tooltip";
import { Field } from "@/components/ui/Field";
import { Input, Textarea } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { toE164 } from "@/lib/phone";
import type { InvoiceDto } from "@/server/invoices";
import { shareText } from "@/lib/email-templates";

export function CreditNoteEmailPanel({ creditNote }: { creditNote: InvoiceDto }) {
  const [to, setTo] = useState(creditNote.client?.email ?? "");
  const [subject, setSubject] = useState(`Credit Note ${creditNote.invoiceNumber}`);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function send() {
    setSending(true);
    setError(null);
    setSent(null);
    try {
      const data = await clientApi<{ emailRecord: { status: string; id: string } }>(
        `/api/credit-notes/${creditNote.id}/email`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to: to || null, subject: subject || null, message: message || null }),
        },
      );
      setSent(data.emailRecord?.status ?? "SENT");
    } catch (e) {
      setError(errorMessage(e, "Could not send the email"));
    } finally {
      setSending(false);
    }
  }

  async function createShareLink(): Promise<string | null> {
    try {
      const data = await clientApi<{ share: { url: string } }>(`/api/credit-notes/${creditNote.id}/share`, {
        method: "POST",
      });
      return data.share.url;
    } catch (e) {
      setError(errorMessage(e, "Could not create the share link"));
      return null;
    }
  }

  async function shareWhatsApp() {
    setError(null);
    const phone = toE164(creditNote.client?.phone);
    if (!phone) {
      setError(
        creditNote.client?.phone
          ? "Include the country code in the client's phone number for WhatsApp (e.g. +44…)."
          : "Add a phone number on the Client step of this credit note to share via WhatsApp.",
      );
      return;
    }
    setSharing(true);
    try {
      const url = await createShareLink();
      if (!url) return;
      const clientName = creditNote.client?.companyName || creditNote.client?.name || "there";
      const text = shareText(clientName, `credit note ${creditNote.invoiceNumber}`, url);
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    } finally {
      setSharing(false);
    }
  }

  async function copyShare() {
    setError(null);
    setCopied(false);
    setSharing(true);
    try {
      const url = await createShareLink();
      if (!url) return;
      const clientName = creditNote.client?.companyName || creditNote.client?.name || "there";
      const text = shareText(clientName, `credit note ${creditNote.invoiceNumber}`, url);
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError("Could not copy to the clipboard.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
        <MailCheck className="size-4 text-primary-600" aria-hidden />
        Send to client
      </h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
        Email sends the credit note as a PDF. WhatsApp shares a secure link that stays live for 30 days.
      </p>

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}
      {sent ? (
        <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          Email sent — status: {sent}.
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        <Field label="To (recipient)">
          <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.com" />
        </Field>
        <Field label="Subject">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Message (optional)">
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={5}
            placeholder="Dear client, please find our credit note attached…"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => void send()}
            loading={sending}
            loadingLabel="Sending…"
            icon={<Send className="size-4" aria-hidden />}
            disabled={!to.trim()}
          >
            Send email
          </Button>
          <ButtonTooltip label="WhatsApp opens a chat with the share link. No setup needed — works with any phone number.">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void shareWhatsApp()}
              loading={sharing && !copied}
              loadingLabel="Preparing…"
              icon={<MessageCircle className="size-4" aria-hidden />}
            >
              WhatsApp
            </Button>
          </ButtonTooltip>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void copyShare()}
            disabled={sharing}
            icon={copied ? <Check className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
      </div>
    </div>
  );
}
