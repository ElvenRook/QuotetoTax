"use client";

import { useEffect, useId, useState } from "react";
import { Send, MailCheck, ShieldAlert, MessageCircle, Link2, Check, MessageSquare } from "lucide-react";
import type { QuoteDto } from "@/server/quotations";
import { Button } from "@/components/ui/Button";
import { ButtonTooltip } from "@/components/ui/Tooltip";
import { Field } from "@/components/ui/Field";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useEmailDefaults } from "@/components/quote/useEmailDefaults";
import { toE164 } from "@/lib/phone";
import { shareText } from "@/lib/email-templates";

export function EmailSendPanel({ quote, aiPending = false }: { quote: QuoteDto; aiPending?: boolean }) {
  const toId = useId();
  const subjectId = useId();
  const messageId = useId();
  const [to, setTo] = useState(quote.client?.email ?? "");
  const [subject, setSubject] = useState(`Your quotation ${quote.quoteNumber}`);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [smsSent, setSmsSent] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const { applyDefaults, markSubjectTouched, markMessageTouched } = useEmailDefaults();

  useEffect(() => {
    applyDefaults(
      { QUOTE_NUMBER: quote.quoteNumber, CLIENT_NAME: quote.client?.companyName || quote.client?.name || "there" },
      setSubject,
      setMessage,
    );
  }, [applyDefaults, quote]);

  async function send() {
    setSending(true);
    setError(null);
    setSent(null);
    try {
      const data = await clientApi<{ emailRecord: { status: string; id: string } }>(`/api/quotations/${quote.id}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: to || null, subject: subject || null, message: message || null }),
      });
      setSent(data.emailRecord?.status ?? "SENT");
    } catch (e) {
      setError(errorMessage(e, "Could not send the email"));
    } finally {
      setSending(false);
    }
  }

  async function createShare(): Promise<string | null> {
    try {
      const data = await clientApi<{ share: { url: string } }>(`/api/quotations/${quote.id}/share`, { method: "POST" });
      return data.share.url;
    } catch (e) {
      setError(errorMessage(e, "Could not create the share link"));
      return null;
    }
  }

  async function shareWhatsApp() {
    setError(null);
    const phone = toE164(quote.client?.phone);
    if (!phone) {
      setError(
        quote.client?.phone
          ? "Include the country code in the client's phone number for WhatsApp (e.g. +44…)."
          : "Add a phone number on the Client step of this quotation to share via WhatsApp.",
      );
      return;
    }
    setSharing(true);
    try {
      const url = await createShare();
      if (!url) return;
      const clientName = quote.client?.companyName || quote.client?.name || "there";
      const text = shareText(clientName, `quotation ${quote.quoteNumber}`, url);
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
      const url = await createShare();
      if (!url) return;
      const clientName = quote.client?.companyName || quote.client?.name || "there";
      const text = shareText(clientName, `quotation ${quote.quoteNumber}`, url);
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError("Could not copy to the clipboard.");
    } finally {
      setSharing(false);
    }
  }

  async function shareSms() {
    setError(null);
    setSmsSent(false);
    const phone = toE164(quote.client?.phone);
    if (!phone) {
      setError(
        quote.client?.phone
          ? "Include the country code in the client's phone number for SMS (e.g. +44…)."
          : "Add a phone number on the Client step of this quotation to send via SMS.",
      );
      return;
    }
    setSendingSms(true);
    try {
      const url = await createShare();
      if (!url) return;
      await clientApi(`/api/quotations/${quote.id}/sms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: phone,
          shareUrl: url,
          quoteNumber: quote.quoteNumber,
          totalPence: quote.grandTotalPence,
        }),
      });
      setSmsSent(true);
    } catch (e) {
      setError(errorMessage(e, "Could not send SMS"));
    } finally {
      setSendingSms(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
        <MailCheck className="size-4 text-primary-600" aria-hidden /> Send to client
      </h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
        Email sends the quotation as a PDF. WhatsApp and SMS share a secure link that stays live for 30 days.
      </p>

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}
      {sent ? (
        <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          Email sent — status: {sent}.
        </p>
      ) : null}
      {smsSent ? (
        <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          SMS sent successfully.
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        <Field label="To (recipient)" htmlFor={toId}>
          <input
            id={toId}
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="client@example.com"
            className="w-full rounded-md border border-slate-500 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
          />
        </Field>
        <Field label="Subject" htmlFor={subjectId}>
          <input
            id={subjectId}
            type="text"
            value={subject}
            onChange={(e) => {
              markSubjectTouched();
              setSubject(e.target.value);
            }}
            className="w-full rounded-md border border-slate-500 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
          />
        </Field>
        <Field label="Message (optional)" htmlFor={messageId}>
          <textarea
            id={messageId}
            value={message}
            onChange={(e) => {
              markMessageTouched();
              setMessage(e.target.value);
            }}
            rows={4}
            placeholder="Dear client, please find our quotation attached…"
            className="w-full rounded-md border border-slate-500 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => void send()}
            loading={sending}
            loadingLabel="Sending…"
            icon={<Send className="size-4" aria-hidden />}
            disabled={!to.trim() || aiPending}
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
              disabled={aiPending}
            >
              WhatsApp
            </Button>
          </ButtonTooltip>
          <ButtonTooltip label="SMS requires a Twilio account in Settings > Integrations. Most users send from their phone for free.">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void shareSms()}
              loading={sendingSms}
              loadingLabel="Sending…"
              icon={<MessageSquare className="size-4" aria-hidden />}
              disabled={aiPending}
            >
              SMS
            </Button>
          </ButtonTooltip>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void copyShare()}
            disabled={aiPending || sharing}
            icon={copied ? <Check className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          WhatsApp and share links are private — each link has a unique token, is valid for 30 days, and can be
          regenerated any time.
        </p>
        {aiPending ? (
          <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <ShieldAlert className="size-3.5 shrink-0" aria-hidden />
            Review the AI-drafted content above before sending.
          </p>
        ) : null}
      </div>
    </div>
  );
}