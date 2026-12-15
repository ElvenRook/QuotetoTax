"use client";

import { useEffect, useState } from "react";
import { Send, MailCheck, Sparkles, RefreshCw, MessageCircle, Link2, Check, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ButtonTooltip } from "@/components/ui/Tooltip";
import { Field } from "@/components/ui/Field";
import { Input, Textarea } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useEmailDefaults } from "@/components/quote/useEmailDefaults";
import { toE164 } from "@/lib/phone";
import { formatPenceAsGBP } from "@/lib/money";
import type { InvoiceDto } from "@/server/invoices";
import { shareText } from "@/lib/email-templates";

export function InvoiceEmailPanel({
  invoice,
  isChaser,
  chaserSuggestion,
}: {
  invoice: InvoiceDto;
  isChaser?: boolean;
  chaserSuggestion?: { subject: string; message: string } | null;
}) {
  const [to, setTo] = useState(invoice.client?.email ?? "");
  const [subject, setSubject] = useState(
    chaserSuggestion?.subject ?? `Invoice ${invoice.invoiceNumber}${isChaser ? " — payment reminder" : ""}`,
  );
  const [message, setMessage] = useState(chaserSuggestion?.message ?? "");
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const [paymentNote, setPaymentNote] = useState<string | null>(null);
  const { applyDefaults, markSubjectTouched, markMessageTouched } = useEmailDefaults({ kind: "invoice" });

  // Fill from business settings, but never clobber an AI-drafted chaser or
  // anything the user has typed. Chasers keep their reminder-flavoured defaults.
  useEffect(() => {
    if (isChaser || chaserSuggestion) return;
    applyDefaults(
      {
        INVOICE_NUMBER: invoice.invoiceNumber,
        CLIENT_NAME: invoice.client?.companyName || invoice.client?.name || "there",
        AMOUNT: formatPenceAsGBP(invoice.outstandingPence ?? 0),
        DUE_DATE: invoice.dueAt
          ? new Date(invoice.dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
          : "",
      },
      setSubject,
      setMessage,
    );
  }, [applyDefaults, isChaser, chaserSuggestion, invoice]);

  async function send() {
    setSending(true);
    setError(null);
    setSent(null);
    setPaymentNote(null);
    try {
      const data = await clientApi<{
        emailRecord: { status: string; id: string };
        payment?: { included: boolean; message?: string | null };
      }>(`/api/invoices/${invoice.id}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: to || null, subject: subject || null, message: message || null, isChaser: isChaser || false }),
      });
      setSent(data.emailRecord?.status ?? "SENT");
      setPaymentNote(data.payment && !data.payment.included ? (data.payment.message ?? null) : null);
    } catch (e) {
      setError(errorMessage(e, "Could not send the email"));
    } finally {
      setSending(false);
    }
  }

  async function createShare(): Promise<string | null> {
    try {
      const data = await clientApi<{ share: { url: string } }>(`/api/invoices/${invoice.id}/share`, { method: "POST" });
      return data.share.url;
    } catch (e) {
      setError(errorMessage(e, "Could not create the share link"));
      return null;
    }
  }

  async function shareWhatsApp() {
    setError(null);
    const phone = toE164(invoice.client?.phone);
    if (!phone) {
      setError(
        invoice.client?.phone
          ? "Include the country code in the client's phone number for WhatsApp (e.g. +44…)."
          : "Add a phone number on the Client step of this invoice to share via WhatsApp.",
      );
      return;
    }
    setSharing(true);
    try {
      const url = await createShare();
      if (!url) return;
      const clientName = invoice.client?.companyName || invoice.client?.name || "there";
      const text = shareText(clientName, `invoice ${invoice.invoiceNumber}`, url);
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
      const clientName = invoice.client?.companyName || invoice.client?.name || "there";
      const text = shareText(clientName, `invoice ${invoice.invoiceNumber}`, url);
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
    const phone = toE164(invoice.client?.phone);
    if (!phone) {
      setError(
        invoice.client?.phone
          ? "Include the country code in the client's phone number for SMS (e.g. +44…)."
          : "Add a phone number on the Client step of this invoice to send via SMS.",
      );
      return;
    }
    setSendingSms(true);
    try {
      const url = await createShare();
      if (!url) return;
      const clientName = invoice.client?.companyName || invoice.client?.name || "there";
      const text = shareText(clientName, `invoice ${invoice.invoiceNumber}`, url);
      window.open(`sms:${phone}?&body=${encodeURIComponent(text)}`, "_blank");
    } finally {
      setSendingSms(false);
    }
  }

  async function draftChaser() {
    setAiBusy(true);
    setError(null);
    try {
      const data = await clientApi<{ output?: { subject?: string; message?: string } }>("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draftChaser", invoiceId: invoice.id, input: {} }),
      });
      if (data.output?.subject) {
        markSubjectTouched();
        setSubject(data.output.subject);
      }
      if (data.output?.message) {
        markMessageTouched();
        setMessage(data.output.message);
      }
    } catch (e) {
      setError(errorMessage(e, "Could not draft the chaser"));
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
        <MailCheck className="size-4 text-primary-600" aria-hidden />
        {isChaser ? "Send a payment reminder (chaser)" : "Send to client"}
      </h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
        {isChaser
          ? "Sends the invoice as a PDF attachment, with a payment link and QR code so the client can pay on their phone."
          : "Email sends the invoice as a PDF, with a payment link and QR code. WhatsApp and SMS share a secure link that stays live for 30 days."}
      </p>

      <div className="mt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          loading={aiBusy}
          loadingLabel="Drafting…"
          onClick={() => void draftChaser()}
          icon={<Sparkles className="size-4" aria-hidden />}
        >
          AI: draft a reminder
        </Button>
      </div>

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}
      {sent ? (
        <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          Email sent — status: {sent}.
        </p>
      ) : null}
      {paymentNote ? (
        <p role="status" className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {paymentNote}
        </p>
      ) : null}

      <div className="mt-3 space-y-3">
        <Field label="To (recipient)">
          <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@example.com" />
        </Field>
        <Field label="Subject">
          <Input
            value={subject}
            onChange={(e) => {
              markSubjectTouched();
              setSubject(e.target.value);
            }}
          />
        </Field>
        <Field label="Message (optional)">
          <Textarea
            value={message}
            onChange={(e) => {
              markMessageTouched();
              setMessage(e.target.value);
            }}
            rows={5}
            placeholder="Dear client, please find our invoice attached…"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void send()} loading={sending} loadingLabel="Sending…" icon={<Send className="size-4" aria-hidden />} disabled={!to.trim()}>
            {isChaser ? "Send reminder" : "Send email"}
          </Button>
          {!isChaser ? (
            <>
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
              <ButtonTooltip label="SMS opens your phone's messaging app with the share link pre-filled — you send it yourself.">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void shareSms()}
                  loading={sendingSms}
                  loadingLabel="Preparing…"
                  icon={<MessageSquare className="size-4" aria-hidden />}
                >
                  SMS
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
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function RefreshableChaser({ invoice }: { invoice: InvoiceDto }) {
  return <InvoiceEmailPanel key={invoice.updatedAt ? String(invoice.updatedAt) : undefined} invoice={invoice} isChaser />;
}

export function ChaserButton({ invoice }: { invoice: InvoiceDto }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button type="button" variant="secondary" size="md" icon={<RefreshCw className="size-4" aria-hidden />} onClick={() => setOpen((v) => !v)} fullWidth>
        Payment reminder
      </Button>
      {open ? (
        <div className="mt-3">
          <InvoiceEmailPanel invoice={invoice} isChaser />
        </div>
      ) : null}
    </div>
  );
}