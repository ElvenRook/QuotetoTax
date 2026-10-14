"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import {
  Link2,
  Unlink,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import { PageHeader, Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, type ClientApiError } from "@/lib/client-api";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ConnectionStatus {
  connected: boolean;
  provider: string;
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string;
  configured: boolean;
}

interface ProviderInfo {
  label: string;
  description: string;
  color: string;
  bgColor: string;
}

const PROVIDER_INFO: Record<string, ProviderInfo> = {
  xero: {
    label: "Xero",
    description:
      "Connect your Xero account to import contacts, invoices, bills, credit notes, and quotations.",
    color: "text-blue-700 dark:text-blue-400",
    bgColor: "bg-blue-50 dark:bg-blue-900/40",
  },
  quickbooks: {
    label: "QuickBooks",
    description:
      "Import from QuickBooks Online — customers, invoices, bills, and payments.",
    color: "text-emerald-700 dark:text-emerald-400",
    bgColor: "bg-emerald-50 dark:bg-emerald-900/40",
  },
  freeagent: {
    label: "FreeAgent",
    description:
      "Import from FreeAgent — contacts, invoices, bills, and payments (UK-focused).",
    color: "text-violet-700 dark:text-violet-400",
    bgColor: "bg-violet-50 dark:bg-violet-900/40",
  },
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function OAuthConnectorPage({ provider }: { provider: string }) {
  const searchParams = useSearchParams();
  const info = PROVIDER_INFO[provider] ?? PROVIDER_INFO.xero;

  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [importResult, setImportResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Check for success/error from OAuth redirect
  const connected = searchParams.get("connected");
  const errorParam = searchParams.get("error");

  // Fetch connection status
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await clientApi<ConnectionStatus>(`/api/import/providers/${provider}/status`);
        if (!cancelled) setStatus(data);
      } catch {
        if (!cancelled) setError("Failed to check connection status");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [provider]);

  // Clean up URL params after handling them
  useEffect(() => {
    if (connected || errorParam) {
      const url = new URL(window.location.href);
      url.searchParams.delete("connected");
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());
    }
    if (connected) {
      let cancelled = false;
      void (async () => {
        setLoading(true);
        setError(null);
        try {
          const data = await clientApi<ConnectionStatus>(`/api/import/providers/${provider}/status`);
          if (!cancelled) setStatus(data);
        } catch {
          if (!cancelled) setError("Failed to check connection status");
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => { cancelled = true; };
    }
    if (errorParam) {
      queueMicrotask(() => setError(errorParam));
    }
  }, [connected, errorParam, provider]);

  // Connect — redirect to OAuth authorization
  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const data = await clientApi<{ url: string }>(`/api/import/providers/${provider}/connect`);
      window.location.href = data.url;
    } catch (e) {
      const err = e as ClientApiError;
      setError(err.message || "Failed to initiate connection");
      setConnecting(false);
    }
  };

  // Import data from connected provider
  const handleImport = async () => {
    setImporting(true);
    setError(null);
    try {
      // First, dry-run preview
      await clientApi(`/api/import/providers/${provider}/import`, {
        method: "POST",
        body: JSON.stringify({ confirm: false }),
      });

      // Then, confirmed import
      const result = await clientApi<Record<string, unknown>>(`/api/import/providers/${provider}/import`, {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      });

      setImportResult(result);
    } catch (e) {
      const err = e as ClientApiError;
      setError(err.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  // Disconnect
  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      await clientApi(`/api/import/providers/${provider}/disconnect`, { method: "POST" });
      // Re-fetch status after disconnect
      setLoading(true);
      try {
        const data = await clientApi<ConnectionStatus>(`/api/import/providers/${provider}/status`);
        setStatus(data);
      } catch {
        setError("Failed to check connection status");
      } finally {
        setLoading(false);
      }
    } catch {
      setError("Failed to disconnect");
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <RefreshCw className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
      </div>
    );
  }

  const isConfigured = status?.configured ?? false;
  const isConnected = status?.connected ?? false;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Import from ${info.label}`}
        description={info.description}
        icon={
          <div className={`flex size-8 items-center justify-center rounded-lg ${info.bgColor}`}>
            <ExternalLink className={`size-5 ${info.color}`} aria-hidden />
          </div>
        }
      />

      {error && (
        <Card className="border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
          <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
            <AlertCircle className="size-5 shrink-0" />
            <p className="text-sm">{error}</p>
          </div>
        </Card>
      )}

      {!isConfigured && (
        <Card className="border-amber-200 bg-amber-50 p-6 dark:border-amber-800 dark:bg-amber-900/20">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                {info.label} is not configured
              </h3>
              <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
                To use this connector, add the required environment variables. See{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 text-xs dark:bg-amber-900/40">
                  .env.example
                </code>{" "}
                for details.
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-6">
        <div className="space-y-4">
          {/* Connection status */}
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Connection Status
              </h3>
              {isConnected ? (
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Connected as {status?.providerUserId || "Unknown"} · Connected{" "}
                  {new Date(status?.connectedAt || "").toLocaleDateString()}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Not connected
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isConnected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 dark:bg-green-900/40 dark:text-green-400">
                  <CheckCircle2 className="size-3.5" />
                  Connected
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-400">
                  Disconnected
                </span>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4 dark:border-zinc-700">
            {!isConnected ? (
              <Button
                onClick={handleConnect}
                disabled={!isConfigured || connecting}
                className="gap-2"
              >
                <Link2 className="size-4" />
                {connecting ? "Redirecting..." : `Connect to ${info.label}`}
              </Button>
            ) : (
              <>
                <Button
                  onClick={handleImport}
                  disabled={importing}
                  className="gap-2"
                >
                  <Download className="size-4" />
                  {importing ? "Importing..." : "Import Data"}
                </Button>
                <Button
                  variant="secondary"
                  onClick={handleConnect}
                  disabled={connecting}
                  className="gap-2"
                >
                  <RefreshCw className="size-4" />
                  Reconnect
                </Button>
                <Button
                  variant="danger"
                  onClick={handleDisconnect}
                  disabled={disconnecting}
                  className="gap-2"
                >
                  <Unlink className="size-4" />
                  Disconnect
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Import results */}
      {importResult !== null && (
        <Card className="p-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Import Complete
          </h3>
          <pre className="mt-2 overflow-auto rounded bg-slate-50 p-3 text-xs text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
            {JSON.stringify(importResult, null, 2) as string}
          </pre>
        </Card>
      )}

      {/* Help text */}
      <Card className="bg-slate-50 p-4 dark:bg-zinc-800/50">
        <h4 className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
          How it works
        </h4>
        <ul className="mt-2 space-y-1 text-xs text-slate-500 dark:text-zinc-400">
          <li>1. Click &quot;Connect&quot; to authorize {info.label} access</li>
          <li>2. You&apos;ll be redirected to {info.label} to approve</li>
          <li>3. After approval, return here and click &quot;Import Data&quot;</li>
          <li>4. Review the import results — all data is additive, nothing is overwritten</li>
        </ul>
      </Card>
    </div>
  );
}
