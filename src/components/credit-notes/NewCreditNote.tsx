"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

export function NewCreditNote({ originalInvoiceId, originalInvoiceNumber }: { originalInvoiceId: string; originalInvoiceNumber: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [title, setTitle] = useState(`Credit note for ${originalInvoiceNumber}`);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setSaving(true);
    setError(null);
    try {
      const data = await clientApi<{ creditNote: { id: string } }>("/api/credit-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalInvoiceId,
          reason: reason || undefined,
          title: title || undefined,
        }),
      });
      router.push(`/credit-notes/${data.creditNote.id}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to create credit note"));
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-lg p-6">
      <h2 className="text-lg font-bold text-slate-900">Create Credit Note</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
        Create a credit note against invoice <span className="font-medium">{originalInvoiceNumber}</span>
      </p>

      {error ? (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
      ) : null}

      <div className="mt-6 space-y-4">
        <Field label="Title">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Credit note title"
          />
        </Field>
        <Field label="Reason for credit note">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Work cancelled, overcharge correction, items not delivered"
            rows={3}
          />
        </Field>
      </div>

      <div className="mt-6 flex gap-3">
        <Button variant="secondary" onClick={() => router.back()} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={create} disabled={saving}>
          {saving ? "Creating..." : "Create credit note"}
        </Button>
      </div>
    </Card>
  );
}
