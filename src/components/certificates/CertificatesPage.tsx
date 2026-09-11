"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  Upload,
  FileText,
  Trash2,
  ExternalLink,
  Clock,
  CheckCircle,
  Archive,
  Search,
  Link2,
  X,
} from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type CertificateType =
  // Gas & Oil
  | "CP12"
  | "CP14"
  | "BOILER_INSTALL"
  | "BOILER_SERVICE"
  | "COMMERCIAL_GAS"
  | "OIL_INSTALL"
  | "OIL_SERVICE"
  | "OIL_LANDLORD"
  | "OIL_WARNING"
  // Electrical
  | "EICR"
  | "EIC"
  | "MINOR_WORKS"
  | "PAT"
  | "DANGER_NOTICE"
  | "EV_CHARGER"
  | "SOLAR_PV"
  // Fire Safety
  | "FIRE_ALARM"
  | "EMERGENCY_LIGHT"
  | "FIRE_RISK"
  // Safety & Access
  | "LEGIONELLA"
  | "RISK_ASSESSMENT"
  | "METHOD_STATEMENT"
  | "ASBESTOS"
  | "PASMA"
  | "IPAF"
  | "CSCS"
  // Water & Environmental
  | "WATER_REGS"
  | "F_GAS"
  // Renewables & Energy
  | "MCS"
  | "EPC"
  // Catch-all
  | "UPLOAD";

type CertificateStatus = "DRAFT" | "COMPLETED" | "ARCHIVED";

interface Certificate {
  id: string;
  certificateType: CertificateType;
  certificateNumber: string;
  customLabel: string | null;
  status: CertificateStatus;
  source: "GENERATED" | "UPLOADED";
  inspectionDate: string;
  validUntil: string | null;
  originalFileName: string | null;
  createdAt: string;
}

interface CertificateSummary {
  total: number;
  active: number;
  expiring: number;
  expired: number;
  byType: { type: CertificateType; count: number }[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CERT_TYPE_LABELS: Record<CertificateType, string> = {
  // Gas & Oil
  CP12: "Gas Safety (CP12)",
  CP14: "Gas Warning (CP14)",
  BOILER_INSTALL: "Boiler Installation",
  BOILER_SERVICE: "Boiler Service",
  COMMERCIAL_GAS: "Commercial Gas",
  OIL_INSTALL: "Oil Installation (CD/10)",
  OIL_SERVICE: "Oil Service (CD/11)",
  OIL_LANDLORD: "Landlord Oil (CD/12)",
  OIL_WARNING: "Oil Warning (CD/14)",
  // Electrical
  EICR: "EICR",
  EIC: "EIC",
  MINOR_WORKS: "Minor Works",
  PAT: "PAT Test",
  DANGER_NOTICE: "Danger Notice",
  EV_CHARGER: "EV Charger",
  SOLAR_PV: "Solar PV",
  // Fire Safety
  FIRE_ALARM: "Fire Alarm",
  EMERGENCY_LIGHT: "Emergency Light",
  FIRE_RISK: "Fire Risk Assessment",
  // Safety & Access
  LEGIONELLA: "Legionella",
  RISK_ASSESSMENT: "Risk Assessment",
  METHOD_STATEMENT: "Method Statement",
  ASBESTOS: "Asbestos",
  PASMA: "PASMA",
  IPAF: "IPAF",
  CSCS: "CSCS",
  // Water & Environmental
  WATER_REGS: "Water Regulations",
  F_GAS: "F-Gas",
  // Renewables & Energy
  MCS: "MCS",
  EPC: "EPC",
  // Catch-all
  UPLOAD: "Uploaded Certificate",
};

const STATUS_CONFIG: Record<CertificateStatus, { label: string; icon: typeof Clock; color: string }> = {
  DRAFT: { label: "Draft", icon: Clock, color: "text-amber-600 bg-amber-50" },
  COMPLETED: { label: "Completed", icon: CheckCircle, color: "text-emerald-600 bg-emerald-50" },
  ARCHIVED: { label: "Archived", icon: Archive, color: "text-gray-600 bg-gray-50" },
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function daysUntil(iso: string): number {
  const now = new Date();
  const target = new Date(iso);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function getExpiryBadge(validUntil: string | null): { label: string; color: string } | null {
  if (!validUntil) return null;
  const days = daysUntil(validUntil);
  if (days < 0) return { label: "Expired", color: "text-red-700 bg-red-50" };
  if (days <= 30) return { label: `${days}d left`, color: "text-amber-700 bg-amber-50" };
  if (days <= 90) return { label: `${days}d left`, color: "text-blue-700 bg-blue-50" };
  return { label: `${days}d left`, color: "text-emerald-700 bg-emerald-50" };
}

const ACCEPTED_FILE_TYPES = ".pdf,.jpg,.jpeg,.png,.webp";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CertificatesPage() {
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<CertificateType | "">("");
  const [filterStatus, setFilterStatus] = useState<CertificateStatus | "">("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const router = useRouter();

  // Summary data
  const { data: summary, refetch: refetchSummary } = useAsyncData<CertificateSummary>(
    (signal) => clientApi<CertificateSummary>("/api/certificates/summary", { signal }),
    [],
  );

  // Certificate list with filters
  const listUrl = `/api/certificates?${new URLSearchParams({
    ...(searchQuery && { q: searchQuery }),
    ...(filterType && { type: filterType }),
    ...(filterStatus && { status: filterStatus }),
  }).toString()}`;

  const { data: listData, loading, refetch } = useAsyncData<{ items: Certificate[]; total: number }>(
    (signal) => clientApi<{ items: Certificate[]; total: number }>(listUrl, { signal }),
    [searchQuery, filterType, filterStatus],
  );

  useRefreshOnFocus(() => {
    refetch();
    refetchSummary();
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const certificates = listData?.items ?? [];

  // ---------------------------------------------------------------------------
  // Upload handler
  // ---------------------------------------------------------------------------

  async function handleFileUpload(files: FileList | File[]) {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setUploading(true);
    setError(null);

    let failed = 0;
    for (const file of fileArray) {
      if (file.size > 20 * 1024 * 1024) {
        setError(`${file.name} is too large (max 20MB)`);
        failed++;
        continue;
      }
      if (!file.type.match(/^(application\/pdf|image\/(jpeg|png|webp))$/)) {
        setError(`${file.name} is not a supported file type`);
        failed++;
        continue;
      }

      try {
        const form = new FormData();
        form.append("file", file);
        form.append("certificateType", "UPLOAD");
        form.append("inspectionDate", new Date().toISOString().split("T")[0]);
        form.append("customLabel", file.name.replace(/\.[^/.]+$/, ""));
        await clientApi<{ certificate: Certificate }>("/api/certificates/create", {
          method: "POST",
          body: form,
        });
      } catch {
        failed++;
      }
    }

    setUploading(false);
    if (failed > 0) {
      setError(`${failed} file(s) failed to upload`);
    }
    refetch();
    refetchSummary();
  }

  // ---------------------------------------------------------------------------
  // Delete handler
  // ---------------------------------------------------------------------------

  async function handleDelete(id: string) {
    if (!confirm("Delete this certificate? This cannot be undone.")) return;
    setDeletingId(id);
    try {
      await clientApi(`/api/certificates/${id}`, { method: "DELETE" });
      refetch();
      refetchSummary();
    } catch {
      setError("Failed to delete certificate");
    } finally {
      setDeletingId(null);
    }
  }

  // ---------------------------------------------------------------------------
  // Share handler
  // ---------------------------------------------------------------------------

  async function handleShare(id: string) {
    try {
      const result = await clientApi<{ url: string; token: string }>(`/api/certificates/${id}/share`, {
        method: "POST",
      });
      await navigator.clipboard.writeText(result.url);
      alert("Share link copied to clipboard!");
    } catch {
      setError("Failed to create share link");
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance Certificates"
        description="Manage gas safety, electrical, and trade compliance certificates"
        actions={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
              <span className="ml-1">Upload</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => router.push("/certificates/new")}
            >
              <FileText className="h-4 w-4" />
              <span className="ml-1">New Certificate</span>
            </Button>
          </div>
        }
      />

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_FILE_TYPES}
        multiple
        className="hidden"
        onChange={(e) => e.target.files && handleFileUpload(e.target.files)}
      />

      {/* Error display */}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card className="p-4">
            <div className="text-2xl font-bold text-gray-900">{summary.total}</div>
            <div className="text-sm text-gray-500">Total</div>
          </Card>
          <Card className="p-4">
            <div className="text-2xl font-bold text-emerald-600">{summary.active}</div>
            <div className="text-sm text-gray-500">Active</div>
          </Card>
          <Card className="p-4">
            <div className="text-2xl font-bold text-amber-600">{summary.expiring}</div>
            <div className="text-sm text-gray-500">Expiring Soon</div>
          </Card>
          <Card className="p-4">
            <div className="text-2xl font-bold text-red-600">{summary.expired}</div>
            <div className="text-sm text-gray-500">Expired</div>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search certificates..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as CertificateType | "")}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="">All Types</option>
            {Object.entries(CERT_TYPE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as CertificateStatus | "")}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
      </Card>

      {/* Certificate list */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner className="h-8 w-8" />
        </div>
      ) : certificates.length === 0 ? (
        <EmptyState
          icon={<Shield className="h-12 w-12" />}
          title="No certificates"
          description="Upload an existing certificate or create a new one from a template."
          action={
            <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              <span className="ml-1">Upload Certificate</span>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {certificates.map((cert) => {
            const statusConfig = STATUS_CONFIG[cert.status];
            const expiryBadge = getExpiryBadge(cert.validUntil);
            return (
              <Card key={cert.id} className="p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-emerald-700">
                        {cert.certificateNumber}
                      </span>
                      <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", statusConfig.color)}>
                        <statusConfig.icon className="mr-1 h-3 w-3" />
                        {statusConfig.label}
                      </span>
                      {cert.source === "UPLOADED" && (
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                          Uploaded
                        </span>
                      )}
                      {expiryBadge && (
                        <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", expiryBadge.color)}>
                          {expiryBadge.label}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-sm text-gray-600">
                      {CERT_TYPE_LABELS[cert.certificateType]}
                      {cert.customLabel && ` — ${cert.customLabel}`}
                    </div>
                    <div className="mt-1 text-xs text-gray-400">
                      Inspected: {formatDate(cert.inspectionDate)}
                      {cert.validUntil && ` · Expires: ${formatDate(cert.validUntil)}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleShare(cert.id)}
                      title="Share"
                    >
                      <Link2 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => router.push(`/certificates/${cert.id}`)}
                      title="View"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                    {cert.status === "DRAFT" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(cert.id)}
                        disabled={deletingId === cert.id}
                        title="Delete"
                      >
                        {deletingId === cert.id ? (
                          <Spinner className="h-4 w-4" />
                        ) : (
                          <Trash2 className="h-4 w-4 text-red-500" />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
