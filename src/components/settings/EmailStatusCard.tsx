"use client";

import { useEffect, useState } from "react";
import { MailCheck, MailX, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface EmailStatus {
  configured: boolean;
  provider: string;
  host: string;
  from: string;
}

export function EmailStatusCard({ businessEmail }: { businessEmail: string }) {
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [to, setTo] = useState(businessEmail);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    void clientApi<{ status: EmailStatus }>("/api/settings/email-status")
      .then((data) => setStatus(data.status))
      .catch(() => setStatus({ configured: false, provider: "", host: "", from: "" }));
  }, []);

  useEffect(() => {
    if (businessEmail && !to) setTo(businessEmail);
  }, [businessEmail, to]);

  async function testEmail() {
    setTesting(true);
    setError(null);
    setSent(false);
    try {
      await clientApi("/api/settings/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: to.trim() }),
      });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e, "Could not send the test email"));
    } finally {
      setTesting(false);
    }
  }

  if (!status) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        {status.configured ? (
          <MailCheck className="size-4 text-emerald-600" aria-hidden />
        ) : (
          <MailX className="size-4 text-amber-600" aria-hidden />
        )}
        Email provider
      </h3>

      {status.configured ? (
        <p className="mt-1 text-xs text-slate-600">
          Sending via <span className="font-medium">{status.provider === "resend" ? "Resend API" : `SMTP (${status.host})`}</span>
          {status.from ? ` from ${status.from}` : ""}.
        </p>
      ) : (
        <p className="mt-1 text-xs text-amber-700">
          Email sending is not configured on this server yet. Set the EMAIL_* / RESEND_API_KEY values in your
          environment (see .env.example) to enable password resets and PDF sending.
        </p>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Send a test email to" htmlFor="testEmailTo">
          <Input id="testEmailTo" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => void testEmail()}
          loading={testing}
          loadingLabel="Sending…"
          icon={<Send className="size-4" aria-hidden />}
          disabled={!to.trim()}
        >
          Send test email
        </Button>
      </div>

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}
      {sent ? (
        <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
          Test email sent. Check the inbox (and spam folder) of {to.trim()}.
        </p>
      ) : null}
    </div>
  );
}