"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Download,
  Share2,
  Trash2,
  FileText,
  CheckCircle,
  Clock,
  Archive,
} from "lucide-react";
import { PageHeader, Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi } from "@/lib/client-api";
import { cn } from "@/lib/cn";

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
  businessId: string;
  clientId: string | null;
  quotationId: string | null;
  certificateType: CertificateType;
  certificateNumber: string;
  customLabel: string | null;
  status: CertificateStatus;
  source: "GENERATED" | "UPLOADED";
  inspectionDate: string;
  validUntil: string | null;
  propertyAddressLine1: string | null;
  propertyAddressLine2: string | null;
  propertyCity: string | null;
  propertyPostcode: string | null;
  dataJson: Record<string, unknown>;
  engineerName: string | null;
  engineerSignature: string | null;
  engineerSignedAt: string | null;
  engineerRegNumber: string | null;
  engineerIdCardNumber: string | null;
  pdfPath: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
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
    month: "long",
    year: "numeric",
  });
}

function daysUntil(iso: string): number {
  const now = new Date();
  const target = new Date(iso);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function getValidityPeriod(fromIso: string, toIso: string): string {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const diffMs = to.getTime() - from.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return "Immediate / No validity period";
  if (diffDays < 60) return `${diffDays} days`;
  const months = Math.round(diffDays / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"}`;
  const years = Math.round(months / 12);
  if (years === 1) return "1 year";
  if (months % 12 === 0) return `${years} years`;
  return `${years} year${years === 1 ? "" : "s"} (${months} months)`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CertificateDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signName, setSignName] = useState("");
  const [signRegNumber, setSignRegNumber] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { id } = await params;
        const result = await clientApi<{ certificate: Certificate }>(`/api/certificates/${id}`);
        if (!cancelled) {
          setCertificate(result.certificate);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setError("Failed to load certificate");
          setLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [params]);

  async function handleDelete() {
    if (!certificate) return;
    if (!confirm("Delete this certificate? This cannot be undone.")) return;
    setDeleting(true);
    try {
      await clientApi(`/api/certificates/${certificate.id}`, { method: "DELETE" });
      router.push("/certificates");
    } catch {
      setError("Failed to delete certificate");
      setDeleting(false);
    }
  }

  async function handleShare() {
    if (!certificate) return;
    try {
      const result = await clientApi<{ url: string }>(`/api/certificates/${certificate.id}/share`, {
        method: "POST",
      });
      await navigator.clipboard.writeText(result.url);
      alert("Share link copied to clipboard!");
    } catch {
      setError("Failed to create share link");
    }
  }

  async function handleSign() {
    if (!certificate || !signName.trim()) return;
    setSigning(true);
    try {
      const result = await clientApi<{ certificate: Certificate }>(`/api/certificates/${certificate.id}/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: signName,
          signatureDataUrl: "data:image/png;base64,...", // Placeholder — real implementation would use signature pad
          regNumber: signRegNumber || undefined,
        }),
      });
      setCertificate(result.certificate);
      setSignName("");
      setSignRegNumber("");
    } catch {
      setError("Failed to sign certificate");
    } finally {
      setSigning(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error || !certificate) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Certificate"
          actions={
            <Button variant="ghost" size="sm" onClick={() => router.push("/certificates")}>
              <ArrowLeft className="h-4 w-4" />
              <span className="ml-1">Back</span>
            </Button>
          }
        />
        <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error || "Certificate not found"}
        </div>
      </div>
    );
  }

  const statusConfig = STATUS_CONFIG[certificate.status];
  const isExpired = certificate.validUntil && daysUntil(certificate.validUntil) < 0;
  const isExpiringSoon = certificate.validUntil && daysUntil(certificate.validUntil) <= 30 && !isExpired;

  return (
    <div className="space-y-6">
      <PageHeader
        title={certificate.certificateNumber}
        description={CERT_TYPE_LABELS[certificate.certificateType]}
        icon={<FileText className="h-6 w-6" />}
        actions={
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => router.push("/certificates")}>
              <ArrowLeft className="h-4 w-4" />
              <span className="ml-1">Back</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={handleShare}>
              <Share2 className="h-4 w-4" />
              <span className="ml-1">Share</span>
            </Button>
            {certificate.status === "DRAFT" && (
              <Button variant="ghost" size="sm" onClick={handleDelete} disabled={deleting}>
                <Trash2 className="h-4 w-4 text-red-500" />
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
      )}

      {/* Status badges */}
      <div className="flex flex-wrap gap-2">
        <span className={cn("inline-flex items-center rounded-full px-3 py-1 text-sm font-medium", statusConfig.color)}>
          <statusConfig.icon className="mr-1.5 h-4 w-4" />
          {statusConfig.label}
        </span>
        {certificate.source === "UPLOADED" && (
          <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700">
            Uploaded
          </span>
        )}
        {isExpired && (
          <span className="inline-flex items-center rounded-full bg-red-50 px-3 py-1 text-sm font-medium text-red-700">
            Expired
          </span>
        )}
        {isExpiringSoon && (
          <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-700">
            Expiring Soon
          </span>
        )}
      </div>

      {/* Details grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Certificate details */}
        <Card className="p-6">
          <h3 className="mb-4 text-lg font-medium text-gray-900">Certificate Details</h3>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm text-gray-500">Inspection Date</dt>
              <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.inspectionDate)}</dd>
            </div>
            {certificate.validUntil && (
              <div>
                <dt className="text-sm text-gray-500">Valid Until</dt>
                <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.validUntil)}</dd>
              </div>
            )}
            {certificate.validUntil && (
              <div>
                <dt className="text-sm text-gray-500">Validity Period</dt>
                <dd className="text-sm font-medium text-gray-900">
                  {getValidityPeriod(certificate.inspectionDate, certificate.validUntil)}
                  {isExpired && (
                    <span className="ml-2 text-red-600">(Expired)</span>
                  )}
                  {isExpiringSoon && !isExpired && (
                    <span className="ml-2 text-amber-600">({daysUntil(certificate.validUntil)} days left)</span>
                  )}
                </dd>
              </div>
            )}
            {certificate.customLabel && (
              <div>
                <dt className="text-sm text-gray-500">Label</dt>
                <dd className="text-sm font-medium text-gray-900">{certificate.customLabel}</dd>
              </div>
            )}
            <div>
              <dt className="text-sm text-gray-500">Created</dt>
              <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.createdAt)}</dd>
            </div>
          </dl>
        </Card>

        {/* Property address */}
        <Card className="p-6">
          <h3 className="mb-4 text-lg font-medium text-gray-900">Property Address</h3>
          {certificate.propertyAddressLine1 ? (
            <address className="not-italic text-sm text-gray-900">
              {certificate.propertyAddressLine1}<br />
              {certificate.propertyAddressLine2 && <>{certificate.propertyAddressLine2}<br /></>}
              {certificate.propertyCity && <>{certificate.propertyCity}<br /></>}
              {certificate.propertyPostcode}
            </address>
          ) : (
            <p className="text-sm text-gray-500">No address recorded</p>
          )}
        </Card>

        {/* Engineer sign-off */}
        <Card className="p-6">
          <h3 className="mb-4 text-lg font-medium text-gray-900">Engineer Sign-off</h3>
          {certificate.engineerName ? (
            <dl className="space-y-3">
              <div>
                <dt className="text-sm text-gray-500">Name</dt>
                <dd className="text-sm font-medium text-gray-900">{certificate.engineerName}</dd>
              </div>
              {certificate.engineerRegNumber && (
                <div>
                  <dt className="text-sm text-gray-500">Registration Number</dt>
                  <dd className="text-sm font-medium text-gray-900">{certificate.engineerRegNumber}</dd>
                </div>
              )}
              {certificate.engineerSignedAt && (
                <div>
                  <dt className="text-sm text-gray-500">Signed At</dt>
                  <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.engineerSignedAt)}</dd>
                </div>
              )}
            </dl>
          ) : certificate.status === "COMPLETED" ? (
            <p className="text-sm text-gray-500">Not yet signed</p>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">Engineer Name</label>
                <input
                  type="text"
                  value={signName}
                  onChange={(e) => setSignName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Registration Number</label>
                <input
                  type="text"
                  value={signRegNumber}
                  onChange={(e) => setSignRegNumber(e.target.value)}
                  placeholder="Gas Safe / NICEIC / ECA number"
                  className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSign}
                disabled={signing || !signName.trim()}
              >
                {signing ? "Signing..." : "Sign Certificate"}
              </Button>
            </div>
          )}
        </Card>

        {/* File attachment */}
        <Card className="p-6">
          <h3 className="mb-4 text-lg font-medium text-gray-900">File</h3>
          {certificate.pdfPath ? (
            <div className="flex items-center gap-3">
              <FileText className="h-8 w-8 text-gray-400" />
              <div>
                <div className="text-sm font-medium text-gray-900">
                  {certificate.originalFileName || "Certificate file"}
                </div>
                <div className="text-xs text-gray-500">
                  {certificate.mimeType} · {certificate.fileSizeBytes ? `${(certificate.fileSizeBytes / 1024).toFixed(1)} KB` : "Unknown size"}
                </div>
              </div>
              <Button variant="ghost" size="sm">
                <Download className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <p className="text-sm text-gray-500">No file attached</p>
          )}
        </Card>
      </div>
    </div>
  );
}
