"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plug, CheckCircle2, RefreshCw, Eye, EyeOff, MessageSquare, Send, CloudUpload, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface IntegrationConfig {
  id: string;
  provider: string;
  hasClientId: boolean;
  hasClientSecret: boolean;
  redirectUri: string | null;
  environment: string | null;
  updatedAt: string;
}

interface ProviderMeta {
  label: string;
  description: string;
  color: string;
  bgColor: string;
  fields: { key: string; label: string; placeholder: string; secret?: boolean }[];
}

// ---------------------------------------------------------------------------
// Provider definitions
// ---------------------------------------------------------------------------

const PROVIDERS: Record<string, ProviderMeta> = {
  xero: {
    label: "Xero",
    description: "Import contacts, invoices, bills, credit notes, and quotations from Xero.",
    color: "text-blue-700 dark:text-blue-400",
    bgColor: "bg-blue-50 dark:bg-blue-900/40",
    fields: [
      { key: "clientId", label: "Client ID", placeholder: "Your Xero app client ID" },
      { key: "clientSecret", label: "Client Secret", placeholder: "Your Xero app client secret", secret: true },
      { key: "redirectUri", label: "Redirect URI (optional)", placeholder: "https://yourdomain.com/api/import/xero/callback" },
    ],
  },
  quickbooks: {
    label: "QuickBooks",
    description: "Import customers, invoices, bills, and payments from QuickBooks Online.",
    color: "text-emerald-700 dark:text-emerald-400",
    bgColor: "bg-emerald-50 dark:bg-emerald-900/40",
    fields: [
      { key: "clientId", label: "Client ID", placeholder: "Your QuickBooks app client ID" },
      { key: "clientSecret", label: "Client Secret", placeholder: "Your QuickBooks app client secret", secret: true },
      { key: "redirectUri", label: "Redirect URI (optional)", placeholder: "https://yourdomain.com/api/import/quickbooks/callback" },
      { key: "environment", label: "Environment", placeholder: "sandbox or production" },
    ],
  },
  freeagent: {
    label: "FreeAgent",
    description: "Import contacts, invoices, bills, and payments from FreeAgent (UK-focused).",
    color: "text-violet-700 dark:text-violet-400",
    bgColor: "bg-violet-50 dark:bg-violet-900/40",
    fields: [
      { key: "clientId", label: "Client ID", placeholder: "Your FreeAgent app client ID" },
      { key: "clientSecret", label: "Client Secret", placeholder: "Your FreeAgent app client secret", secret: true },
      { key: "redirectUri", label: "Redirect URI (optional)", placeholder: "https://yourdomain.com/api/import/freeagent/callback" },
    ],
  },
};

const PROVIDER_KEYS = ["xero", "quickbooks", "freeagent"] as const;

// ---------------------------------------------------------------------------
// Provider Card Component
// ---------------------------------------------------------------------------

function ProviderCard({
  provider,
  meta,
  config,
  onSaved,
}: {
  provider: string;
  meta: ProviderMeta;
  config: IntegrationConfig | null;
  onSaved: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showSecrets, setShowSecrets] = useState(false);

  const isConfigured = config?.hasClientId && config?.hasClientSecret;

  function set(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    // Validate required fields
    if (!form.clientId?.trim()) {
      setError("Client ID is required.");
      return;
    }
    if (!form.clientSecret?.trim()) {
      setError("Client Secret is required.");
      return;
    }

    setSaving(true);
    try {
      await clientApi(`/api/settings/integrations/${provider}`, {
        method: "POST",
        body: JSON.stringify({
          clientId: form.clientId.trim(),
          clientSecret: form.clientSecret.trim(),
          redirectUri: form.redirectUri?.trim() || undefined,
          environment: form.environment?.trim() || undefined,
        }),
      });
      setSaved(true);
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Failed to save credentials."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      await clientApi(`/api/settings/integrations/${provider}`, { method: "DELETE" });
      setForm({});
      setExpanded(false);
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Failed to disconnect."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      {/* Header — always visible */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-4 p-5 text-left hover:bg-slate-50 dark:hover:bg-zinc-900/50 transition-colors"
        aria-expanded={expanded}
      >
        <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", meta.bgColor)}>
          <Plug className={cn("size-5", meta.color)} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{meta.label}</h3>
            {isConfigured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-900/30 dark:text-green-400">
                <CheckCircle2 className="size-3" aria-hidden /> Configured
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                Not configured
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-500 line-clamp-1">{meta.description}</p>
        </div>
        <RefreshCw className={cn("size-4 shrink-0 text-slate-400 transition-transform", expanded && "rotate-180")} aria-hidden />
      </button>

      {/* Expanded form */}
      {expanded && (
        <div className="border-t border-slate-200 dark:border-zinc-800 px-5 py-4">
          <form onSubmit={handleSave} className="space-y-4" noValidate>
            {meta.fields.map((field) => (
              <Field key={field.key} label={field.label} htmlFor={`${provider}-${field.key}`} optional={field.key !== "clientId" && field.key !== "clientSecret"}>
                <div className="relative">
                  <Input
                    id={`${provider}-${field.key}`}
                    type={field.secret && !showSecrets ? "password" : "text"}
                    value={form[field.key] ?? ""}
                    onChange={(e) => set(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    autoComplete={field.secret ? "off" : undefined}
                  />
                  {field.secret && (
                    <button
                      type="button"
                      onClick={() => setShowSecrets((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300"
                      aria-label={showSecrets ? "Hide secrets" : "Show secrets"}
                    >
                      {showSecrets ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  )}
                </div>
              </Field>
            ))}

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-400">
                {error}
              </p>
            )}
            {saved && (
              <p className="flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-900/20 dark:text-green-400">
                <CheckCircle2 className="size-4" aria-hidden /> Credentials saved.
              </p>
            )}

            <div className="flex items-center gap-2">
              <Button type="submit" loading={saving} loadingLabel="Saving…">
                Save credentials
              </Button>
              {isConfigured && (
                <Button type="button" variant="danger" loading={deleting} loadingLabel="Disconnecting…" onClick={handleDelete}>
                  Disconnect
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// SMS Provider Card (Twilio / HTTP API)
// ---------------------------------------------------------------------------

interface SmsConfig {
  id: string;
  provider: string;
  hasAccountSid: boolean;
  hasAuthToken: boolean;
  fromNumber: string;
  updatedAt: string;
}

function SmsProviderCard({ onSaved }: { onSaved: () => void }) {
  const [config, setConfig] = useState<SmsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showSecrets, setShowSecrets] = useState(false);

  // Test SMS state
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testSent, setTestSent] = useState(false);

  const isConfigured = config?.hasAccountSid && config?.hasAuthToken;

  useEffect(() => {
    void clientApi<{ config: SmsConfig | null }>("/api/settings/sms-config")
      .then((data) => {
        setConfig(data.config);
        if (data.config) {
          setForm({
            accountSid: "",
            authToken: "",
            fromNumber: data.config.fromNumber ?? "",
          });
        }
      })
      .catch(() => setConfig(null))
      .finally(() => setLoading(false));
  }, []);

  function setField(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    if (!form.accountSid?.trim()) {
      setError("Account SID / URL is required.");
      return;
    }
    if (!form.authToken?.trim()) {
      setError("Auth Token is required.");
      return;
    }

    setSaving(true);
    try {
      await clientApi("/api/settings/sms-config", {
        method: "POST",
        body: JSON.stringify({
          provider: "twilio",
          accountSid: form.accountSid.trim(),
          authToken: form.authToken.trim(),
          fromNumber: form.fromNumber?.trim() || "",
        }),
      });
      setSaved(true);
      onSaved();
      // Reload config to show configured status
      const data = await clientApi<{ config: SmsConfig | null }>("/api/settings/sms-config");
      setConfig(data.config);
    } catch (e) {
      setError(errorMessage(e, "Failed to save credentials."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      await clientApi("/api/settings/sms-config", { method: "DELETE" });
      setForm({ accountSid: "", authToken: "", fromNumber: "" });
      setExpanded(false);
      setConfig(null);
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Failed to disconnect."));
    } finally {
      setDeleting(false);
    }
  }

  async function handleTestSms() {
    setTesting(true);
    setTestError(null);
    setTestSent(false);
    try {
      await clientApi("/api/settings/test-sms", {
        method: "POST",
        body: JSON.stringify({ to: testTo.trim() }),
      });
      setTestSent(true);
    } catch (e) {
      setTestError(errorMessage(e, "Could not send the test SMS"));
    } finally {
      setTesting(false);
    }
  }

  if (loading) return null;

  return (
    <Card className="overflow-hidden">
      {/* Header — always visible */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-4 p-5 text-left hover:bg-slate-50 dark:hover:bg-zinc-900/50 transition-colors"
        aria-expanded={expanded}
      >
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/40">
          <MessageSquare className="size-5 text-red-700 dark:text-red-400" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Twilio SMS</h3>
            {isConfigured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-900/30 dark:text-green-400">
                <CheckCircle2 className="size-3" aria-hidden /> Configured
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                Not configured
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-500 line-clamp-1">
            Send quotations, invoices, and notifications by SMS via Twilio.
          </p>
        </div>
        <RefreshCw className={cn("size-4 shrink-0 text-slate-400 transition-transform", expanded && "rotate-180")} aria-hidden />
      </button>

      {/* Expanded form */}
      {expanded && (
        <div className="border-t border-slate-200 dark:border-zinc-800 px-5 py-4 space-y-4">
          <form onSubmit={handleSave} className="space-y-4" noValidate>
            <Field label="Account SID" htmlFor="twilio-accountSid">
              <Input
                id="twilio-accountSid"
                type="text"
                value={form.accountSid ?? ""}
                onChange={(e) => setField("accountSid", e.target.value)}
                placeholder={isConfigured ? "•••••••••••••••• (leave blank to keep current)" : "Your Twilio Account SID"}
                autoComplete="off"
              />
            </Field>

            <Field label="Auth Token" htmlFor="twilio-authToken">
              <div className="relative">
                <Input
                  id="twilio-authToken"
                  type={showSecrets ? "text" : "password"}
                  value={form.authToken ?? ""}
                  onChange={(e) => setField("authToken", e.target.value)}
                  placeholder={isConfigured ? "•••••••••••••••• (leave blank to keep current)" : "Your Twilio Auth Token"}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowSecrets((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300"
                  aria-label={showSecrets ? "Hide secrets" : "Show secrets"}
                >
                  {showSecrets ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>

            <Field label="From Number" htmlFor="twilio-fromNumber" hint="E.164 format, e.g. +447XXXXXXXXX">
              <Input
                id="twilio-fromNumber"
                type="tel"
                value={form.fromNumber ?? ""}
                onChange={(e) => setField("fromNumber", e.target.value)}
                placeholder="+447XXXXXXXXX"
              />
            </Field>

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-400">
                {error}
              </p>
            )}
            {saved && (
              <p className="flex items-center gap-1.5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-900/20 dark:text-green-400">
                <CheckCircle2 className="size-4" aria-hidden /> Credentials saved.
              </p>
            )}

            <div className="flex items-center gap-2">
              <Button type="submit" loading={saving} loadingLabel="Saving…">
                Save credentials
              </Button>
              {isConfigured && (
                <Button type="button" variant="danger" loading={deleting} loadingLabel="Disconnecting…" onClick={handleDelete}>
                  Disconnect
                </Button>
              )}
            </div>
          </form>

          {/* Test SMS section */}
          {isConfigured && (
            <div className="border-t border-slate-100 dark:border-zinc-800 pt-4">
              <h4 className="text-xs font-medium text-slate-600 dark:text-zinc-400 mb-2">Send a test SMS</h4>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field label="Phone number" htmlFor="twilio-test-to" className="sm:flex-1 sm:min-w-0">
                  <Input
                    id="twilio-test-to"
                    type="tel"
                    value={testTo}
                    onChange={(e) => setTestTo(e.target.value)}
                    placeholder="+447XXXXXXXXX"
                  />
                </Field>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => void handleTestSms()}
                  loading={testing}
                  loadingLabel="Sending…"
                  icon={<Send className="size-4" aria-hidden />}
                  disabled={!testTo.trim()}
                >
                  Send test SMS
                </Button>
              </div>
              {testError && (
                <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{testError}</p>
              )}
              {testSent && (
                <p className="mt-2 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700 dark:bg-green-950/40 dark:text-green-300">
                  Test SMS sent to {testTo.trim()}.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Xero push sync (Phase C.1) — feature flag + connection health
// ---------------------------------------------------------------------------

interface XeroPushHealth {
  enabled: boolean;
  connected: boolean;
  pushReady: boolean;
  hasWriteScopes: boolean;
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string | null;
}

/** Mirrors DEFAULT_XERO_ACCOUNT_MAPPING in src/server/xero-push.ts (client-safe copy). */
const DEFAULT_ACCOUNT_CODES = {
  salesAccountCode: "200",
  defaultPurchasesAccountCode: "429",
  defaultBankAccountCode: "090",
  mileageAccountCode: "449",
};

interface AccountCodeField {
  key: keyof typeof DEFAULT_ACCOUNT_CODES;
  label: string;
  hint: string;
}

const ACCOUNT_CODE_FIELDS: AccountCodeField[] = [
  { key: "salesAccountCode", label: "Sales account", hint: "Invoice income posts here (Xero default 200)" },
  { key: "defaultPurchasesAccountCode", label: "Purchases account", hint: "Expenses and supplier bills (default 429)" },
  { key: "defaultBankAccountCode", label: "Bank account", hint: "Payments and spend transactions post here (default 090)" },
  { key: "mileageAccountCode", label: "Mileage account", hint: "Mileage claims post here (default 449)" },
];

/**
 * Local edit of BusinessSettings.xeroAccountMappingJson. Unknown keys
 * (hmrcCategoryOverrides) are preserved on save — this form only owns the
 * four scalar codes.
 */
function XeroAccountCodesCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [codes, setCodes] = useState<Record<keyof typeof DEFAULT_ACCOUNT_CODES, string>>({
    ...DEFAULT_ACCOUNT_CODES,
  });

  useEffect(() => {
    let cancelled = false;
    void clientApi<{ settings: { xeroAccountMappingJson?: string | null } | null }>("/api/business")
      .then((data) => {
        if (cancelled) return;
        try {
          const parsed: unknown = JSON.parse(data.settings?.xeroAccountMappingJson || "{}");
          if (parsed && typeof parsed === "object") {
            const obj = parsed as Record<string, unknown>;
            setCodes({
              salesAccountCode:
                typeof obj.salesAccountCode === "string" && obj.salesAccountCode.trim()
                  ? obj.salesAccountCode
                  : DEFAULT_ACCOUNT_CODES.salesAccountCode,
              defaultPurchasesAccountCode:
                typeof obj.defaultPurchasesAccountCode === "string" && obj.defaultPurchasesAccountCode.trim()
                  ? obj.defaultPurchasesAccountCode
                  : DEFAULT_ACCOUNT_CODES.defaultPurchasesAccountCode,
              defaultBankAccountCode:
                typeof obj.defaultBankAccountCode === "string" && obj.defaultBankAccountCode.trim()
                  ? obj.defaultBankAccountCode
                  : DEFAULT_ACCOUNT_CODES.defaultBankAccountCode,
              mileageAccountCode:
                typeof obj.mileageAccountCode === "string" && obj.mileageAccountCode.trim()
                  ? obj.mileageAccountCode
                  : DEFAULT_ACCOUNT_CODES.mileageAccountCode,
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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const trimmed = Object.fromEntries(
      Object.entries(codes).map(([k, v]) => [k, v.trim()]),
    ) as Record<keyof typeof DEFAULT_ACCOUNT_CODES, string>;
    for (const field of ACCOUNT_CODE_FIELDS) {
      if (!trimmed[field.key]) {
        setError(`${field.label} is required — every pushed line needs an account code.`);
        return;
      }
    }
    setSaving(true);
    try {
      // Merge onto the stored JSON so hmrcCategoryOverrides survive the edit.
      const existing = await clientApi<{ settings: { xeroAccountMappingJson?: string | null } | null }>(
        "/api/business",
      );
      let overrides: unknown = {};
      try {
        const parsed: unknown = JSON.parse(existing.settings?.xeroAccountMappingJson || "{}");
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
          xeroAccountMappingJson: JSON.stringify({ ...trimmed, hmrcCategoryOverrides: overrides }),
        }),
      });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e, "Could not save the account codes."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;

  return (
    <Card className="p-5">
      <div className="flex min-w-0 items-start gap-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/40">
          <CloudUpload className="size-5 text-blue-700 dark:text-blue-400" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Xero account codes</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-500">
            Where pushed records post in your Xero chart of accounts. Match them to your Xero
            organisation before running a period push.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        {ACCOUNT_CODE_FIELDS.map((field) => (
          <Field key={field.key} label={field.label} htmlFor={`xero-account-${field.key}`} hint={field.hint}>
            <Input
              id={`xero-account-${field.key}`}
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={codes[field.key]}
              onChange={(e) => setCodes((c) => ({ ...c, [field.key]: e.target.value }))}
              placeholder={DEFAULT_ACCOUNT_CODES[field.key]}
              autoComplete="off"
            />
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
              <CheckCircle2 className="size-4" aria-hidden /> Account codes saved.
            </p>
          )}
          <div className="mt-3">
            <Button type="submit" loading={saving} loadingLabel="Saving…">
              Save account codes
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function XeroPushCard({
  health,
  onSaved,
}: {
  health: XeroPushHealth | null;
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
        body: JSON.stringify({ xeroPushEnabled: next }),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Could not update the Xero push setting."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/40">
            <CloudUpload className="size-5 text-blue-700 dark:text-blue-400" aria-hidden />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Push sync to Xero</h3>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                  enabled
                    ? "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                    : "bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400",
                )}
              >
                {enabled ? "Enabled" : "Disabled"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-500">
              Manual period batches — invoices, clients, payments, supplier bills, expenses and
              mileage — pushed from the tax pages into Xero. Nothing pushes automatically; you
              choose when each quarter or tax year is sent. Xero always stays authoritative.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Push sync to Xero"
          disabled={saving || !health}
          onClick={() => void toggle()}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
            enabled ? "bg-primary-600" : "bg-slate-300 dark:bg-zinc-600",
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
          <span className="min-w-0">Connect a Xero account before pushing — sync stays idle until then.</span>
          <Link href="/import/xero" className="font-medium underline hover:no-underline">
            Connect Xero
          </Link>
        </div>
      )}

      {enabled && connected && !health?.hasWriteScopes && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            This Xero connection was made before write access was required — reconnect to grant it.
          </span>
          <Link href="/import/xero" className="font-medium underline hover:no-underline">
            Reconnect Xero
          </Link>
        </div>
      )}

      {enabled && connected && health?.hasWriteScopes && (
        <p className="mt-3 text-xs text-slate-500 dark:text-zinc-500">
          Connected{health.providerUserId ? ` · tenant ${health.providerUserId}` : ""}
          {health.connectedAt ? ` · since ${new Date(health.connectedAt).toLocaleDateString()}` : ""}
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

// ---------------------------------------------------------------------------
// Main IntegrationsSection Component
// ---------------------------------------------------------------------------

export function IntegrationsSection() {
  const [configs, setConfigs] = useState<IntegrationConfig[]>([]);
  const [xeroPush, setXeroPush] = useState<XeroPushHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await clientApi<{ configs: IntegrationConfig[]; xeroPush?: XeroPushHealth }>(
          "/api/settings/integrations",
        );
        if (!cancelled) {
          setConfigs(data.configs);
          setXeroPush(data.xeroPush ?? null);
        }
      } catch {
        // Silently handle — cards will show "not configured"
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-500">
        <RefreshCw className="size-4 animate-spin" aria-hidden /> Loading integrations…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Integrations</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-500">
          Connect your accounting software and SMS provider. Credentials are stored encrypted in your database.
        </p>
      </div>

      <XeroPushCard health={xeroPush} onSaved={() => setRefreshKey((k) => k + 1)} />

      {xeroPush?.enabled ? <XeroAccountCodesCard /> : null}

      <SmsProviderCard onSaved={() => setRefreshKey((k) => k + 1)} />

      <div className="space-y-3">
        {PROVIDER_KEYS.map((key) => (
          <ProviderCard
            key={key}
            provider={key}
            meta={PROVIDERS[key]}
            config={configs.find((c) => c.provider === key) ?? null}
            onSaved={() => setRefreshKey((k) => k + 1)}
          />
        ))}
      </div>

      <p className="text-xs text-slate-400 dark:text-zinc-600">
        Credentials are encrypted with AES-256-GCM and stored in your database. They never leave your server.
        You can also configure these via environment variables — see <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-zinc-800">.env.example</code>.
      </p>
    </div>
  );
}
