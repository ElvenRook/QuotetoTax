"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Eraser, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { clientApi, errorMessage } from "@/lib/client-api";

export function PrivacySection({
  aiPrivacyMode,
  onChangeAiPrivacyMode,
}: {
  aiPrivacyMode: boolean;
  onChangeAiPrivacyMode: (value: boolean) => void;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <ShieldCheck className="size-4 text-primary-600" aria-hidden /> AI privacy mode
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          When on, AI features run entirely on this device — no quotation, client or invoice data is sent to an
          external AI provider. Draft quality is reduced but your data never leaves the machine.
        </p>
        <label className="mt-3 flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
          <input type="checkbox" checked={aiPrivacyMode} onChange={(e) => onChangeAiPrivacyMode(e.target.checked)} className="mt-1 size-4" />
          <span>Use offline-only AI (GDPR-safe)</span>
        </label>
      </div>

      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
        Read our full{" "}
        <Link href="/privacy" className="font-medium text-primary-700 dark:text-primary-400 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400">
          Privacy Policy
        </Link>{" "}
        for how client data is stored, retained and erased, and the{" "}
        <Link href="/cookies" className="font-medium text-primary-700 dark:text-primary-400 underline underline-offset-2 hover:text-primary-800 dark:hover:text-primary-400">
          Cookie &amp; Storage Policy
        </Link>{" "}
        for every cookie and browser-storage key the app uses.
      </p>

      <div className="border-t border-slate-100 pt-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <Download className="size-4 text-primary-600" aria-hidden /> Subject access request
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          UK GDPR gives individuals the right to a copy of their personal data. Export everything we hold on a client
          as a JSON file.
        </p>
        <div className="mt-3">
          <ExportClientDataButton />
        </div>
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
          <Eraser className="size-4 text-primary-600" aria-hidden /> Right to erasure
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Erase a client&apos;s personal data. For legal reasons (HMRC record-keeping) invoices and quotations keep
          their amounts and dates but are anonymised, and related email records are scheduled for deletion after the
          statutory retention period.
        </p>
        <div className="mt-3">
          <EraseClientDataButton />
        </div>
      </div>
    </div>
  );
}

function ExportClientDataButton() {
  const [client, setClient] = useState<PickableClient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function exportData() {
    if (!client) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const data = await clientApi<Record<string, unknown>>("/api/privacy/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: client.id }),
      });
      const blob = new Blob([JSON.stringify(data ?? {}, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `client-data-${client.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDone(true);
    } catch (e) {
      setError(errorMessage(e, "Could not export client data"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <ClientPicker value={client} onSelect={setClient} onClear={() => setClient(null)} />
      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}
      {done ? (
        <p className="rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">Download started.</p>
      ) : null}
      <Button type="button" variant="secondary" loading={busy} loadingLabel="Exporting…" disabled={!client} onClick={() => void exportData()}>
        Export client data
      </Button>
    </div>
  );
}

function EraseClientDataButton() {
  const confirmAction = useConfirm();
  const [client, setClient] = useState<PickableClient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function erase() {
    if (!client) return;
    if (!await confirmAction({ title: "Erase client data?", message: "Erase this client's personal data? This cannot be undone. Invoices and quotations are anonymised but kept for HMRC.", variant: "danger", confirmLabel: "Erase" })) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await clientApi("/api/privacy/erasure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: client.id }),
      });
      setDone(true);
      setClient(null);
    } catch (e) {
      setError(errorMessage(e, "Could not erase client data"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <ClientPicker value={client} onSelect={setClient} onClear={() => setClient(null)} />
      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}
      {done ? (
        <p className="rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">Client data erased. Legal records retained anonymously.</p>
      ) : null}
      <Button type="button" variant="danger" loading={busy} loadingLabel="Erasing…" disabled={!client} onClick={() => void erase()}>
        Erase client data
      </Button>
    </div>
  );
}