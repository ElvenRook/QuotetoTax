"use client";

import { useEffect, useState } from "react";
import { MessageSquareCheck, MessageSquareX, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface SmsStatus {
  configured: boolean;
  provider: string;
  from: string;
}

export function SmsStatusCard() {
  const [status, setStatus] = useState<SmsStatus | null>(null);
  const [to, setTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    void clientApi<{ status: SmsStatus }>("/api/settings/sms-status")
      .then((data) => setStatus(data.status))
      .catch(() => setStatus({ configured: false, provider: "", from: "" }));
  }, []);

  async function testSms() {
    setTesting(true);
    setError(null);
    setSent(false);
    try {
      await clientApi("/api/settings/test-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: to.trim() }),
      });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e, "Could not send the test SMS"));
    } finally {
      setTesting(false);
    }
  }

  if (!status) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
        {status.configured ? (
          <MessageSquareCheck className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden />
        ) : (
          <MessageSquareX className="size-4 text-amber-700 dark:text-amber-400" aria-hidden />
        )}
        SMS provider
      </h3>

      {status.configured ? (
        <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
          Sending via{" "}
          <span className="font-medium">
            {status.provider === "twilio" ? "Twilio" : "HTTP API"}
          </span>
          {status.from ? ` from ${status.from}` : ""}.
        </p>
      ) : (
        <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
          SMS sending is not configured. Set the SMS_* / TWILIO_* values in your
          environment, or add credentials in the{" "}
          <span className="font-medium">Integrations</span> tab to enable text message notifications.
        </p>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Send a test SMS to" htmlFor="testSmsTo" className="sm:flex-1 sm:min-w-0">
          <Input
            id="testSmsTo"
            type="tel"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="+447XXXXXXXXX"
          />
        </Field>
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => void testSms()}
          loading={testing}
          loadingLabel="Sending…"
          icon={<Send className="size-4" aria-hidden />}
          disabled={!to.trim()}
        >
          Send test SMS
        </Button>
      </div>

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>
      ) : null}
      {sent ? (
        <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700 dark:text-green-400 dark:bg-green-950/40 dark:text-green-300">
          Test SMS sent to {to.trim()}.
        </p>
      ) : null}
    </div>
  );
}
