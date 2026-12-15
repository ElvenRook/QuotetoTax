"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Inbox,
  MailCheck,
  MailX,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/display";
import { Field } from "@/components/ui/Field";
import { Input, PasswordInput, Select } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import {
  EMAIL_PROVIDER_OPTIONS,
  type EmailProviderKind,
  presetFor,
  presetServerDefaults,
} from "@/lib/email-presets";
import type { SafeBusinessEmailConfig } from "@/server/email-config";
import type { BusinessEmailStatus } from "@/server/email-transport";

interface FormState {
  provider: EmailProviderKind;
  enabled: boolean;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string;
  imapEnabled: boolean;
  imapHost: string;
  imapPort: string;
  imapSecure: boolean;
  imapUser: string;
  imapPass: string;
  imapSaveSent: boolean;
}

function formFromConfig(config: SafeBusinessEmailConfig | null, businessEmail: string, businessName: string): FormState {
  if (config) {
    return {
      provider: config.provider,
      enabled: config.enabled,
      fromName: config.fromName,
      fromEmail: config.fromEmail,
      replyTo: config.replyTo,
      smtpHost: config.smtpHost,
      smtpPort: String(config.smtpPort),
      smtpSecure: config.smtpSecure,
      smtpUser: config.smtpUser,
      smtpPass: "",
      imapEnabled: config.imapEnabled,
      imapHost: config.imapHost,
      imapPort: config.imapPort ? String(config.imapPort) : String(presetFor(config.provider).imap.port),
      imapSecure: config.imapSecure,
      imapUser: config.imapUser || config.smtpUser,
      imapPass: "",
      imapSaveSent: config.imapSaveSent,
    };
  }
  // New accounts are most often Gmail or Google Workspace; the user can switch
  // to Outlook or Custom in one click.
  const smtp = presetServerDefaults("GMAIL");
  return {
    provider: "GMAIL",
    enabled: true,
    fromName: businessName,
    fromEmail: businessEmail,
    replyTo: "",
    smtpHost: smtp.smtpHost,
    smtpPort: String(smtp.smtpPort),
    smtpSecure: smtp.smtpSecure,
    smtpUser: businessEmail,
    smtpPass: "",
    imapEnabled: false,
    imapHost: smtp.imapHost,
    imapPort: String(smtp.imapPort),
    imapSecure: smtp.imapSecure,
    imapUser: businessEmail,
    imapPass: "",
    imapSaveSent: false,
  };
}

function formatDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function EmailSettings({
  initialConfig,
  initialStatus,
  canEdit,
  installerManaged,
  businessEmail,
  businessName,
}: {
  initialConfig: SafeBusinessEmailConfig | null;
  initialStatus: BusinessEmailStatus;
  canEdit: boolean;
  installerManaged: boolean;
  businessEmail: string;
  businessName: string;
}) {
  const [config, setConfig] = useState(initialConfig);
  const [status, setStatus] = useState(initialStatus);
  const [form, setForm] = useState<FormState>(() => formFromConfig(initialConfig, businessEmail, businessName));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testTo, setTestTo] = useState(initialConfig?.fromEmail || businessEmail);

  const preset = presetFor(form.provider);
  const hasStoredPassword = Boolean(config?.hasPassword);
  const hasStoredImapPassword = Boolean(config?.hasImapPassword);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }

  function chooseProvider(kind: EmailProviderKind) {
    const next = presetFor(kind);
    const defaults = presetServerDefaults(kind);
    setForm((current) => ({
      ...current,
      provider: kind,
      smtpHost: defaults.smtpHost,
      smtpPort: String(defaults.smtpPort),
      smtpSecure: defaults.smtpSecure,
      imapHost: defaults.imapHost,
      imapPort: String(defaults.imapPort),
      imapSecure: defaults.imapSecure,
    }));
    if (!next.editable) setNotice(null);
  }

  function changeFromEmail(value: string) {
    setForm((current) => {
      const syncSmtp = !current.smtpUser || current.smtpUser === current.fromEmail;
      const syncImap = !current.imapUser || current.imapUser === current.fromEmail;
      return {
        ...current,
        fromEmail: value,
        smtpUser: syncSmtp ? value : current.smtpUser,
        imapUser: syncImap ? value : current.imapUser,
      };
    });
    setNotice(null);
  }

  function payload() {
    return {
      provider: form.provider,
      enabled: form.enabled,
      fromName: form.fromName.trim() || null,
      fromEmail: form.fromEmail.trim(),
      replyTo: form.replyTo.trim() || null,
      smtpHost: form.smtpHost.trim(),
      smtpPort: Number(form.smtpPort) || (form.smtpSecure ? 465 : 587),
      smtpSecure: form.smtpSecure,
      smtpUser: form.smtpUser.trim() || form.fromEmail.trim(),
      smtpPass: form.smtpPass.trim() || undefined,
      imapEnabled: form.imapEnabled,
      imapHost: form.imapHost.trim() || null,
      imapPort: form.imapEnabled ? Number(form.imapPort) || 993 : null,
      imapSecure: form.imapSecure,
      imapUser: form.imapEnabled ? form.imapUser.trim() || form.fromEmail.trim() : null,
      imapPass: form.imapPass.trim() || undefined,
      imapSaveSent: form.imapEnabled && form.imapSaveSent,
    };
  }

  function applyResult(result: { config: SafeBusinessEmailConfig | null; status: BusinessEmailStatus }) {
    setConfig(result.config);
    setStatus(result.status);
    setForm((current) => ({ ...current, smtpPass: "", imapPass: "" }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await clientApi<{ config: SafeBusinessEmailConfig; status: BusinessEmailStatus }>(
        "/api/settings/email",
        { method: "PUT", body: JSON.stringify(payload()) },
      );
      applyResult(result);
      setTestTo(result.config.fromEmail);
      setNotice("Email settings saved. Sending now uses this account.");
    } catch (e) {
      setError(errorMessage(e, "Could not save the email settings."));
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await clientApi<{ smtp: boolean; imap: boolean; sentMailbox: string | null }>(
        "/api/settings/email/test",
        { method: "POST", body: JSON.stringify(payload()) },
      );
      setNotice(
        result.imap
          ? `Connection worked. SMTP and IMAP both authenticated${result.sentMailbox ? ` — Sent folder: ${result.sentMailbox}` : ""}.`
          : "Connection worked. The mail server accepted the username and password.",
      );
    } catch (e) {
      setError(errorMessage(e, "Could not connect. Check the host, port and password."));
    } finally {
      setTesting(false);
    }
  }

  async function sendTest() {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await clientApi<{ sent: boolean }>("/api/settings/test-email", {
        method: "POST",
        body: JSON.stringify({ to: testTo.trim() }),
      });
      setNotice(`Test email sent to ${testTo.trim()}. Check the inbox (and the spam folder).`);
      setStatus((current) => ({ ...current, lastVerifiedAt: new Date().toISOString(), lastError: null }));
    } catch (e) {
      const message = errorMessage(e, "Could not send the test email.");
      setError(message);
      setStatus((current) => ({ ...current, lastError: message }));
    } finally {
      setSending(false);
    }
  }

  async function remove() {
    setRemoving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await clientApi<{ deleted: boolean; status: BusinessEmailStatus }>("/api/settings/email", {
        method: "DELETE",
      });
      setConfig(null);
      setStatus(result.status);
      setForm(formFromConfig(null, businessEmail, businessName));
      setConfirmRemove(false);
      setNotice("Email account removed. Document emails will use the server settings, if any.");
    } catch (e) {
      setError(errorMessage(e, "Could not remove the email account."));
    } finally {
      setRemoving(false);
    }
  }

  const disabled = !canEdit || saving || testing;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Link
        href="/settings"
        className="inline-flex h-11 items-center gap-1.5 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to settings
      </Link>

      <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-zinc-100 sm:text-2xl">Email</h1>
      <p className="mt-1 text-sm text-text-muted">
        Connect the business email account used to send quotations, invoices and reminders. Messages are sent by your
        own provider, so clients see your address and replies come straight back to you.
      </p>

      {/* Status */}
      <Card className="mt-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-xl",
                status.configured
                  ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400"
                  : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400",
              )}
            >
              {status.configured ? <MailCheck className="size-5" aria-hidden /> : <MailX className="size-5" aria-hidden />}
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                {status.configured ? "Email is ready" : "Email is not set up yet"}
              </p>
              <p className="mt-0.5 text-sm text-text-muted">
                {status.source === "business" && status.configured
                  ? `Sending as ${status.from || "your business address"}${status.fromName ? ` (${status.fromName})` : ""}.`
                  : status.source === "environment"
                    ? "Using the email server configured on this computer."
                    : installerManaged
                      ? "Add an account below so quotations and invoices can be emailed."
                      : "Add an account below, or ask your administrator to configure the server."}
              </p>
              {status.configured && status.lastVerifiedAt ? (
                <p className="mt-1 text-xs text-text-muted">Last verified {formatDate(status.lastVerifiedAt)}.</p>
              ) : null}
              {status.lastError ? (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Last problem: {status.lastError}</p>
              ) : null}
            </div>
          </div>
          {status.configured ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 dark:bg-green-950 dark:text-green-400">
              <Check className="size-3.5" aria-hidden /> Connected
            </span>
          ) : null}
        </div>
      </Card>

      <Card className="mt-4 p-4 sm:p-5 lg:p-6">
        <fieldset disabled={!canEdit} className="min-w-0">
          <legend className="sr-only">Email provider and account</legend>

          {/* Provider */}
          <p id="email-provider-label" className="text-sm font-medium text-slate-800 dark:text-zinc-200">
            Email provider
          </p>
          <div
            role="radiogroup"
            aria-labelledby="email-provider-label"
            className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            {EMAIL_PROVIDER_OPTIONS.map((option) => {
              const selected = form.provider === option.kind;
              return (
                <label
                  key={option.kind}
                  className={cn(
                    "relative flex min-h-11 cursor-pointer flex-col gap-1 rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-primary-600 focus-within:ring-offset-2 dark:focus-within:ring-offset-zinc-900",
                    selected
                      ? "border-primary-600 bg-primary-50 dark:border-primary-500 dark:bg-primary-900/30"
                      : "border-slate-300 bg-white hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800",
                  )}
                >
                  <input
                    type="radio"
                    name="email-provider"
                    value={option.kind}
                    checked={selected}
                    onChange={() => chooseProvider(option.kind)}
                    className="sr-only"
                  />
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    {option.label}
                    {selected ? <Check className="size-4 text-primary-700 dark:text-primary-400" aria-hidden /> : null}
                  </span>
                  <span className="text-xs text-text-muted">{option.summary}</span>
                </label>
              );
            })}
          </div>

          {preset.notice ? (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              {preset.notice}
            </p>
          ) : null}

          {/* Account */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Business email address" htmlFor="email-from" required hint="This is the From address your clients see.">
              <Input
                id="email-from"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={form.fromEmail}
                onChange={(e) => changeFromEmail(e.target.value)}
                placeholder="you@yourbusiness.co.uk"
              />
            </Field>
            <Field label="From name" htmlFor="email-from-name" optional hint="Shown beside the address, for example “Smith & Sons”.">
              <Input
                id="email-from-name"
                value={form.fromName}
                onChange={(e) => set("fromName", e.target.value)}
                placeholder={businessName}
              />
            </Field>
          </div>

          <div className="mt-4">
            <Field
              label="Email password"
              htmlFor="email-pass"
              required={!hasStoredPassword}
              hint={
                hasStoredPassword
                  ? "A password is already saved. Leave this blank to keep it."
                  : preset.passwordHelp
              }
            >
              <PasswordInput
                id="email-pass"
                autoComplete="new-password"
                value={form.smtpPass}
                onChange={(e) => set("smtpPass", e.target.value)}
                placeholder={hasStoredPassword ? "Leave blank to keep the saved password" : "App password or mailbox password"}
              />
            </Field>
            <div className="mt-2 space-y-1 text-xs text-text-muted">
              {hasStoredPassword && preset.passwordHelp ? <p>{preset.passwordHelp}</p> : null}
              {preset.appPasswordUrl ? (
                <a
                  href={preset.appPasswordUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary-700 underline underline-offset-2 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
                >
                  Create a Gmail App Password <ExternalLink className="size-3.5" aria-hidden />
                </a>
              ) : null}
            </div>
          </div>

          {/* Custom server fields (pinned for Gmail/Outlook) */}
          {preset.editable ? (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_120px_160px]">
              <Field label="SMTP host" htmlFor="smtp-host" required hint="From your provider’s help pages.">
                <Input
                  id="smtp-host"
                  value={form.smtpHost}
                  onChange={(e) => set("smtpHost", e.target.value)}
                  placeholder="smtp.example.com"
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
              <Field label="Port" htmlFor="smtp-port" required>
                <Input
                  id="smtp-port"
                  inputMode="numeric"
                  value={form.smtpPort}
                  onChange={(e) => set("smtpPort", e.target.value)}
                  placeholder="587"
                />
              </Field>
              <Field label="Security" htmlFor="smtp-security" required>
                <Select
                  id="smtp-security"
                  value={form.smtpSecure ? "tls" : "starttls"}
                  onChange={(e) => set("smtpSecure", e.target.value === "tls")}
                >
                  <option value="starttls">STARTTLS</option>
                  <option value="tls">SSL/TLS</option>
                </Select>
              </Field>
            </div>
          ) : (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
              Server: <span className="font-medium">{preset.smtp.host}</span> · port {preset.smtp.port} ·{" "}
              {preset.smtp.secure ? "SSL/TLS" : "STARTTLS"} (set automatically)
            </p>
          )}

          {/* Advanced */}
          <details className="mt-5 rounded-lg border border-slate-200 dark:border-zinc-800">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-zinc-300 dark:hover:bg-zinc-800">
              <ShieldCheck className="size-4 text-primary-600" aria-hidden /> Advanced settings
            </summary>
            <div className="grid grid-cols-1 gap-4 border-t border-slate-200 p-3 dark:border-zinc-800 sm:grid-cols-2">
              <Field
                label="SMTP username"
                htmlFor="smtp-user"
                optional
                hint="Leave blank to use the business email address."
              >
                <Input
                  id="smtp-user"
                  value={form.smtpUser}
                  onChange={(e) => set("smtpUser", e.target.value)}
                  autoComplete="username"
                  spellCheck={false}
                />
              </Field>
              <Field label="Reply-to address" htmlFor="email-reply-to" optional hint="Where client replies should go, if different.">
                <Input
                  id="email-reply-to"
                  type="email"
                  inputMode="email"
                  value={form.replyTo}
                  onChange={(e) => set("replyTo", e.target.value)}
                  placeholder={form.fromEmail}
                />
              </Field>

              <div className="sm:col-span-2">
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => set("enabled", e.target.checked)}
                    className="mt-1 size-4"
                  />
                  <span>
                    Use this account for quotations and invoices
                    <span className="block text-xs text-text-muted">
                      Turn off to keep the account saved but fall back to the server’s email settings.
                    </span>
                  </span>
                </label>
              </div>

              <div className="sm:col-span-2 border-t border-slate-200 pt-4 dark:border-zinc-800">
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={form.imapEnabled}
                    onChange={(e) => set("imapEnabled", e.target.checked)}
                    className="mt-1 size-4"
                  />
                  <span>
                    <span className="inline-flex items-center gap-1.5">
                      <Inbox className="size-4 text-primary-600" aria-hidden /> Connect with IMAP
                    </span>
                    <span className="block text-xs text-text-muted">
                      Verifies the mailbox and can keep a copy of sent mail in your Sent folder.
                    </span>
                  </span>
                </label>
              </div>

              {form.imapEnabled ? (
                <>
                  <Field label="IMAP host" htmlFor="imap-host" required>
                    <Input
                      id="imap-host"
                      value={form.imapHost}
                      onChange={(e) => set("imapHost", e.target.value)}
                      placeholder="imap.example.com"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Port" htmlFor="imap-port" required>
                      <Input
                        id="imap-port"
                        inputMode="numeric"
                        value={form.imapPort}
                        onChange={(e) => set("imapPort", e.target.value)}
                        placeholder="993"
                      />
                    </Field>
                    <Field label="Security" htmlFor="imap-security" required>
                      <Select
                        id="imap-security"
                        value={form.imapSecure ? "tls" : "starttls"}
                        onChange={(e) => set("imapSecure", e.target.value === "tls")}
                      >
                        <option value="tls">SSL/TLS</option>
                        <option value="starttls">STARTTLS</option>
                      </Select>
                    </Field>
                  </div>
                  <Field
                    label="IMAP password"
                    htmlFor="imap-pass"
                    optional
                    hint={
                      hasStoredImapPassword
                        ? "Leave blank to keep the saved IMAP password."
                        : "Leave blank to use the same password as SMTP."
                    }
                  >
                    <PasswordInput
                      id="imap-pass"
                      autoComplete="new-password"
                      value={form.imapPass}
                      onChange={(e) => set("imapPass", e.target.value)}
                      placeholder="Same as SMTP"
                    />
                  </Field>
                  <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={form.imapSaveSent}
                      onChange={(e) => set("imapSaveSent", e.target.checked)}
                      className="mt-1 size-4"
                    />
                    <span>
                      Save a copy of sent email in the Sent folder
                      <span className="block text-xs text-text-muted">
                        Optional — your provider may already do this automatically.
                      </span>
                    </span>
                  </label>
                </>
              ) : null}
            </div>
          </details>

          {error ? (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="mt-4 flex items-start gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950/50 dark:text-green-300">
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden /> {notice}
            </p>
          ) : null}

          {canEdit ? (
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button type="button" onClick={save} loading={saving} loadingLabel="Saving.">
                Save email settings
              </Button>
              <Button type="button" variant="secondary" onClick={testConnection} loading={testing} loadingLabel="Testing.">
                Test connection
              </Button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-text-muted">Only an owner or admin can change the email account.</p>
          )}
        </fieldset>
      </Card>

      {/* Test email */}
      {canEdit ? (
        <Card className="mt-4 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
            <Send className="size-4 text-primary-600" aria-hidden /> Send a test email
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            Save first, then send yourself a message to confirm it arrives.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field label="Send to" htmlFor="test-email-to">
                <Input
                  id="test-email-to"
                  type="email"
                  inputMode="email"
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder={form.fromEmail}
                />
              </Field>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={sendTest}
              loading={sending}
              loadingLabel="Sending."
              disabled={!config || !testTo.trim() || disabled}
            >
              Send test email
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Danger zone */}
      {canEdit && config ? (
        <Card className="mt-4 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Remove this account</h2>
          <p className="mt-1 text-sm text-text-muted">
            Quotes and invoices will stop using this account. Nothing already sent is affected.
          </p>
          {confirmRemove ? (
            <div role="alertdialog" aria-labelledby="remove-email-title" aria-describedby="remove-email-desc" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/40">
              <p id="remove-email-title" className="text-sm font-medium text-red-800 dark:text-red-300">
                Remove the email account?
              </p>
              <p id="remove-email-desc" className="mt-1 text-sm text-red-700 dark:text-red-400">
                You can add it again at any time.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="danger" onClick={remove} loading={removing} loadingLabel="Removing.">
                  Yes, remove it
                </Button>
                <Button type="button" variant="secondary" onClick={() => setConfirmRemove(false)} disabled={removing}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="secondary" className="mt-3" onClick={() => setConfirmRemove(true)} icon={<Trash2 className="size-4" aria-hidden />}>
              Remove email account
            </Button>
          )}
        </Card>
      ) : null}

      {removing ? <span className="sr-only" role="status">Removing the email account.</span> : null}
    </div>
  );
}
