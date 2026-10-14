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
import {
  type CertificateType,
  type CertificateStatus,
  CERT_TYPE_LABELS,
  CERT_TYPE_CATEGORY,
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  STATUS_LABELS,
  STATUS_COLORS,
} from "@/lib/certificate-types";
import { SignaturePad } from "@/components/share/SignaturePad";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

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
  const [signDataUrl, setSignDataUrl] = useState<string | null>(null);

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
    if (!certificate || !signName.trim() || !signDataUrl) return;
    setSigning(true);
    try {
      const result = await clientApi<{ certificate: Certificate }>(`/api/certificates/${certificate.id}/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: signName,
          signatureDataUrl: signDataUrl,
          regNumber: signRegNumber || undefined,
        }),
      });
      setCertificate(result.certificate);
      setSignName("");
      setSignRegNumber("");
      setSignDataUrl(null);
    } catch {
      setError("Failed to sign certificate");
    } finally {
      setSigning(false);
    }
  }

  function handleDownload() {
    if (!certificate) return;
    window.open(`/api/certificates/${certificate.id}/download`, "_blank", "noopener,noreferrer");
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
              <Button aria-label="Delete certificate" variant="ghost" size="sm" onClick={handleDelete} disabled={deleting}>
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
        <span className={cn("inline-flex items-center rounded-full px-3 py-1 text-sm font-medium", STATUS_COLORS[certificate.status])}>
          {certificate.status === "DRAFT" && <Clock className="mr-1.5 h-4 w-4" />}
          {certificate.status === "COMPLETED" && <CheckCircle className="mr-1.5 h-4 w-4" />}
          {certificate.status === "ARCHIVED" && <Archive className="mr-1.5 h-4 w-4" />}
          {STATUS_LABELS[certificate.status]}
        </span>
        <span className={cn("inline-flex items-center rounded-full border px-3 py-1 text-sm font-medium", CATEGORY_COLORS[CERT_TYPE_CATEGORY[certificate.certificateType]])}>
          {CATEGORY_LABELS[CERT_TYPE_CATEGORY[certificate.certificateType]]}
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
          <h2 className="mb-4 text-lg font-medium text-gray-900">Certificate Details</h2>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm text-gray-500 dark:text-zinc-400">Inspection Date</dt>
              <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.inspectionDate)}</dd>
            </div>
            {certificate.validUntil && (
              <div>
                <dt className="text-sm text-gray-500 dark:text-zinc-400">Valid Until</dt>
                <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.validUntil)}</dd>
              </div>
            )}
            {certificate.validUntil && (
              <div>
                <dt className="text-sm text-gray-500 dark:text-zinc-400">Validity Period</dt>
                <dd className="text-sm font-medium text-gray-900">
                  {getValidityPeriod(certificate.inspectionDate, certificate.validUntil)}
                  {isExpired && (
                    <span className="ml-2 text-red-600 dark:text-red-400">(Expired)</span>
                  )}
                  {isExpiringSoon && !isExpired && (
                    <span className="ml-2 text-amber-700 dark:text-amber-400">({daysUntil(certificate.validUntil)} days left)</span>
                  )}
                </dd>
              </div>
            )}
            {certificate.customLabel && (
              <div>
                <dt className="text-sm text-gray-500 dark:text-zinc-400">Label</dt>
                <dd className="text-sm font-medium text-gray-900">{certificate.customLabel}</dd>
              </div>
            )}
            <div>
              <dt className="text-sm text-gray-500 dark:text-zinc-400">Created</dt>
              <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.createdAt)}</dd>
            </div>
          </dl>
        </Card>

        {/* Property address */}
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-medium text-gray-900">Property Address</h2>
          {certificate.propertyAddressLine1 ? (
            <address className="not-italic text-sm text-gray-900">
              {certificate.propertyAddressLine1}<br />
              {certificate.propertyAddressLine2 && <>{certificate.propertyAddressLine2}<br /></>}
              {certificate.propertyCity && <>{certificate.propertyCity}<br /></>}
              {certificate.propertyPostcode}
            </address>
          ) : (
            <p className="text-sm text-gray-500 dark:text-zinc-400">No address recorded</p>
          )}
        </Card>

        {/* Engineer sign-off */}
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-medium text-gray-900">Engineer Sign-off</h2>
          {certificate.engineerName ? (
            <dl className="space-y-3">
              <div>
                <dt className="text-sm text-gray-500 dark:text-zinc-400">Name</dt>
                <dd className="text-sm font-medium text-gray-900">{certificate.engineerName}</dd>
              </div>
              {certificate.engineerRegNumber && (
                <div>
                  <dt className="text-sm text-gray-500 dark:text-zinc-400">Registration Number</dt>
                  <dd className="text-sm font-medium text-gray-900">{certificate.engineerRegNumber}</dd>
                </div>
              )}
              {certificate.engineerSignedAt && (
                <div>
                  <dt className="text-sm text-gray-500 dark:text-zinc-400">Signed At</dt>
                  <dd className="text-sm font-medium text-gray-900">{formatDate(certificate.engineerSignedAt)}</dd>
                </div>
              )}
            </dl>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-gray-500 dark:text-zinc-400">Not yet signed</p>
              <div>
                <label className="block text-sm font-medium text-gray-700">Engineer Name</label>
                <input
                  type="text"
                  value={signName}
                  onChange={(e) => setSignName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Registration Number</label>
                <input
                  type="text"
                  value={signRegNumber}
                  onChange={(e) => setSignRegNumber(e.target.value)}
                  placeholder="Gas Safe / NICEIC / ECA number"
                  className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Signature</label>
                <SignaturePad
                  onSignature={(dataUrl) => setSignDataUrl(dataUrl)}
                  onClear={() => setSignDataUrl(null)}
                  disabled={signing}
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSign}
                disabled={signing || !signName.trim() || !signDataUrl}
              >
                {signing ? "Signing..." : "Sign Certificate"}
              </Button>
            </div>
          )}
        </Card>

        {/* File attachment */}
        <Card className="p-6">
          <h2 className="mb-4 text-lg font-medium text-gray-900">File</h2>
          {certificate.pdfPath ? (
            <div className="flex items-center gap-3">
              <FileText className="h-8 w-8 text-gray-400" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-900 truncate">
                  {certificate.originalFileName || "Certificate file"}
                </div>
                <div className="text-xs text-gray-500 dark:text-zinc-400">
                  {certificate.mimeType} · {certificate.fileSizeBytes ? `${(certificate.fileSizeBytes / 1024).toFixed(1)} KB` : "Unknown size"}
                </div>
              </div>
              <Button aria-label="Download certificate file" variant="ghost" size="sm" onClick={handleDownload}>
                <Download className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <p className="text-sm text-gray-500 dark:text-zinc-400">No file attached</p>
          )}
        </Card>
      </div>
    </div>
  );
}
