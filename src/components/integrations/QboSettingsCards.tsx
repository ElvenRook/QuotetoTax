"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CloudUpload, AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

// ---------------------------------------------------------------------------
// QuickBooks push settings (Phase E) — mirror of the Xero cards:
//   QboPushCard          — the qboPushEnabled feature toggle + connection nudge
//   QboAccountMappingCard — Item/Account mapping (catalog dropdowns when
//                           connected, free-text ids as fallback), persisted to
//                           BusinessSettings.qboAccountMappingJson. Unknown keys
//                           (hmrcCategoryOverrides) are preserved on save.
// ---------------------------------------------------------------------------

export interface QboPushHealth {
  enabled: boolean;
  connected: boolean;
  pushReady: boolean;
  hasWriteScopes: boolean;
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string | null;
}

interface QboCatalogItem {
  id: string;
  name: string;
  active: boolean;
}

interface QboCatalogAccount {
  id: string;
  name: string;
  accountType: string;
  active: boolean;
}

interface QboCatalog {
  items: QboCatalogItem[];
  accounts: QboCatalogAccount[];
  fetchedAt: string;
}

type MappingKey = "labourItemId" | "materialsItemId" | "sundryItemId" | "expenseAccountId" | "bankAccountId";

const DEFAULT_MAPPING: Record<MappingKey, string> = {
  labourItemId: "",
  materialsItemId: "",
  sundryItemId: "",
  expenseAccountId: "",
  bankAccountId: "",
};

interface MappingField {
  key: MappingKey;
  label: string;
  hint: string;
  kind: "item" | "account";
  required: boolean;
}

const MAPPING_FIELDS: MappingField[] = [
  { key: "labourItemId", label: "Labour item", hint: "Invoice labour lines post as this QBO service item", kind: "item", required: true },
  { key: "materialsItemId", label: "Materials item", hint: "Invoice materials/other lines post as this QBO item", kind: "item", required: true },
  { key: "sundryItemId", label: "Sundry item (optional)", hint: "Reserved for sundry invoice lines", kind: "item", required: false },
  { key: "expenseAccountId", label: "Expense account", hint: "Supplier bill lines and expenses post here", kind: "account", required: true },
  { key: "bankAccountId", label: "Bank account", hint: "Payments, bill payments and mileage leave this account", kind: "account", required: true },
];

export function QboPushCard({
  health,
  onSaved,
}: {
  health: QboPushHealth | null;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabled = health?.enabled ?? false;
  const connected = health?.connected ?? false;

  async function toggle() {
    const next = !enabled;
    setSaving(true);
    setError(null);
    try {
      await clientApi("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qboPushEnabled: next }),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Could not update the QuickBooks push setting."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-900/40">
            <CloudUpload className="size-5 text-emerald-700 dark:text-emerald-400" aria-hidden />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Push sync to QuickBooks</h3>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                  enabled
                    ? "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                    : "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400",
                )}
              >
                {enabled ? "Enabled" : "Disabled"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-text-muted">
              Manual period batches — invoices, clients, payments, supplier bills, expenses and
              mileage — pushed from the tax pages into QuickBooks Online. Nothing pushes
              automatically; you choose when each quarter or tax year is sent. QuickBooks always
              stays authoritative.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Push sync to QuickBooks"
          disabled={saving || !health}
          onClick={() => void toggle()}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
            enabled ? "bg-primary-600" : "bg-slate-500 dark:bg-zinc-500",
            (saving || !health) && "opacity-60",
          )}
        >
          <span
            className={cn(
              "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
              enabled ? "translate-x-6" : "translate-x-1",
            )}
          />
        </button>
      </div>

      {enabled && !connected && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0">Connect a QuickBooks account before pushing — sync stays idle until then.</span>
          <Link href="/import/quickbooks" className="font-medium underline hover:no-underline">
            Connect QuickBooks
          </Link>
        </div>
      )}

      {enabled && connected && (
        <p className="mt-3 text-xs text-text-muted">
          Connected{health?.providerUserId ? ` · company ${health.providerUserId}` : ""}
          {health?.connectedAt ? ` · since ${new Date(health.connectedAt).toLocaleDateString()}` : ""}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-400">
          {error}
        </p>
      )}
    </Card>
  );
}

/**
 * Local edit of BusinessSettings.qboAccountMappingJson. Loads the live QBO
 * catalog (Items + Accounts) when a connection exists so the mapping uses
 * dropdowns; falls back to free-text numeric ids when the catalog is
 * unavailable (not connected, offline, rate-limited). hmrcCategoryOverrides
 * are preserved on save — this form only owns the five scalar ids.
 */
export function QboAccountMappingCard({ connected }: { connected: boolean }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [catalog, setCatalog] = useState<QboCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [codes, setCodes] = useState<Record<MappingKey, string>>({ ...DEFAULT_MAPPING });

  useEffect(() => {
    let cancelled = false;
    void clientApi<{ settings: { qboAccountMappingJson?: string | null } | null }>("/api/business")
      .then((data) => {
        if (cancelled) return;
        try {
          const parsed: unknown = JSON.parse(data.settings?.qboAccountMappingJson || "{}");
          if (parsed && typeof parsed === "object") {
            const obj = parsed as Record<string, unknown>;
            const str = (key: MappingKey): string =>
              typeof obj[key] === "string" ? (obj[key] as string) : DEFAULT_MAPPING[key];
            setCodes({
              labourItemId: str("labourItemId"),
              materialsItemId: str("materialsItemId"),
              sundryItemId: str("sundryItemId"),
              expenseAccountId: str("expenseAccountId"),
              bankAccountId: str("bankAccountId"),
            });
          }
        } catch {
          // Unparseable stored JSON → keep defaults in the form.
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    void clientApi<QboCatalog>("/api/settings/integrations/quickbooks/catalog")
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch((e) => {
        if (!cancelled) setCatalogError(errorMessage(e, "Could not load the QuickBooks catalogue."));
      });
    return () => {
      cancelled = true;
    };
  }, [connected]);

  function renderSelect(field: MappingField) {
    const rows =
      field.kind === "item"
        ? (catalog?.items ?? []).map((i) => ({ value: i.id, label: i.name, inactive: !i.active }))
        : (catalog?.accounts ?? []).map((a) => ({ value: a.id, label: `${a.name} (${a.accountType})`, inactive: !a.active }));
    return (
      <Select
        id={`qbo-map-${field.key}`}
        value={codes[field.key]}
        onChange={(e) => setCodes((c) => ({ ...c, [field.key]: e.target.value }))}
        autoComplete="off"
      >
        <option value="">
          {field.required ? "Select…" : "None"}
        </option>
        {rows.map((row) => (
          <option key={row.value} value={row.value}>
            {row.label}
            {row.inactive ? " (inactive)" : ""}
          </option>
        ))}
      </Select>
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const trimmed = Object.fromEntries(
      Object.entries(codes).map(([k, v]) => [k, v.trim()]),
    ) as Record<MappingKey, string>;
    for (const field of MAPPING_FIELDS) {
      if (field.required && !trimmed[field.key]) {
        setError(`${field.label} is required — every pushed record needs a mapping.`);
        return;
      }
    }
    setSaving(true);
    try {
      // Merge onto the stored JSON so hmrcCategoryOverrides survive the edit.
      const existing = await clientApi<{ settings: { qboAccountMappingJson?: string | null } | null }>(
        "/api/business",
      );
      let overrides: unknown = {};
      try {
        const parsed: unknown = JSON.parse(existing.settings?.qboAccountMappingJson || "{}");
        if (parsed && typeof parsed === "object") {
          overrides = (parsed as Record<string, unknown>).hmrcCategoryOverrides ?? {};
        }
      } catch {
        overrides = {};
      }
      await clientApi("/api/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qboAccountMappingJson: JSON.stringify({ ...trimmed, hmrcCategoryOverrides: overrides }),
        }),
      });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e, "Could not save the QuickBooks mapping."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;

  return (
    <Card className="p-5">
      <div className="flex min-w-0 items-start gap-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-900/40">
          <CloudUpload className="size-5 text-emerald-700 dark:text-emerald-400" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">QuickBooks mapping</h3>
          <p className="mt-0.5 text-xs text-text-muted">
            Which QuickBooks items and accounts pushed records post to.
            {connected && catalog
              ? " Choose from your live QuickBooks chart of accounts and products/services."
              : " Connect QuickBooks to pick from your live chart of accounts, or enter the QBO ids directly."}
          </p>
        </div>
        {connected && (
          <button
            type="button"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            onClick={() => {
              setCatalog(null);
              setCatalogError(null);
              void clientApi<QboCatalog>("/api/settings/integrations/quickbooks/catalog")
                .then(setCatalog)
                .catch((e) => setCatalogError(errorMessage(e, "Could not load the QuickBooks catalogue.")));
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden /> Refresh catalogue
          </button>
        )}
      </div>

      {catalogError && (
        <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          {catalogError} You can still type the QBO ids manually.
        </p>
      )}

      <form onSubmit={handleSave} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        {MAPPING_FIELDS.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            htmlFor={`qbo-map-${field.key}`}
            hint={catalog ? `${field.hint}${field.required ? "" : " (optional)"}` : `${field.hint} — QBO numeric id${field.required ? "" : " (optional)"}`}
          >
            {catalog ? (
              renderSelect(field)
            ) : (
              <Input
                id={`qbo-map-${field.key}`}
                type="text"
                inputMode="numeric"
                value={codes[field.key]}
                onChange={(e) => setCodes((c) => ({ ...c, [field.key]: e.target.value }))}
                placeholder={field.required ? "Required" : "Optional"}
                autoComplete="off"
              />
            )}
          </Field>
        ))}

        <div className="sm:col-span-2">
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-400">
              {error}
            </p>
          )}
          {saved && (
            <p className="flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-900/20 dark:text-green-400">
              <CheckCircle2 className="size-4" aria-hidden /> QuickBooks mapping saved.
            </p>
          )}
          <div className="mt-3">
            <Button type="submit" loading={saving} loadingLabel="Saving…">
              Save mapping
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
