"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Upload, ArrowLeft, X, FileText, Check } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import {
  type CertificateType,
  CERT_TYPE_LABELS,
  CERT_TYPE_CATEGORY,
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  CATEGORY_ACTIVE_COLORS,
  CERT_TYPES_ORDERED,
  DEFAULT_VALIDITY_DAYS,
} from "@/lib/certificate-types";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ACCEPTED_FILE_TYPES = ".pdf,.jpg,.jpeg,.png,.webp";

interface ClientOption {
  id: string;
  name: string;
  companyName: string | null;
  email: string | null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function NewCertificateForm() {
  const router = useRouter();

  // Form state
  const [selectedType, setSelectedType] = useState<CertificateType | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [inspectionDate, setInspectionDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [validUntil, setValidUntil] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const [clientId, setClientId] = useState("");
  const [propertyAddressLine1, setPropertyAddressLine1] = useState("");
  const [propertyAddressLine2, setPropertyAddressLine2] = useState("");
  const [propertyCity, setPropertyCity] = useState("");
  const [propertyPostcode, setPropertyPostcode] = useState("");

  // UI state
  const [filterCategory, setFilterCategory] = useState<string>("");
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typeDropdownRef = useRef<HTMLDivElement>(null);

  // Fetch clients on mount
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    clientApi<{ items: ClientOption[] }>("/api/clients?take=200", {
      signal: controller.signal,
    })
      .then((res) => { if (!cancelled) setClients(res.items); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setClientsLoading(false); });
    return () => { cancelled = true; controller.abort(); };
  }, []);

  // Compute suggested validUntil based on selected type and inspection date
  function suggestValidUntil(type: CertificateType | null, inspDate: string): string {
    if (!type) return "";
    const days = DEFAULT_VALIDITY_DAYS[type];
    if (!days) return "";
    const insp = new Date(inspDate);
    if (isNaN(insp.getTime())) return "";
    insp.setDate(insp.getDate() + days);
    return insp.toISOString().split("T")[0];
  }

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target as Node)) {
        setTypeDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const filteredTypes = filterCategory
    ? CERT_TYPES_ORDERED.filter((t) => CERT_TYPE_CATEGORY[t] === filterCategory)
    : CERT_TYPES_ORDERED;

  const selectedLabel = selectedType ? CERT_TYPE_LABELS[selectedType] : null;

  async function handleSubmit() {
    if (!selectedType) {
      setError("Please select a certificate type");
      return;
    }
    if (!uploadFile) {
      setError("Please select a file to upload");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("certificateType", selectedType);
      form.append("inspectionDate", inspectionDate);
      if (validUntil) form.append("validUntil", validUntil);
      if (customLabel) form.append("customLabel", customLabel);
      if (clientId) form.append("clientId", clientId);
      if (propertyAddressLine1) form.append("propertyAddressLine1", propertyAddressLine1);
      if (propertyAddressLine2) form.append("propertyAddressLine2", propertyAddressLine2);
      if (propertyCity) form.append("propertyCity", propertyCity);
      if (propertyPostcode) form.append("propertyPostcode", propertyPostcode);

      await clientApi("/api/certificates/create", { method: "POST", body: form });
      router.push("/certificates");
    } catch {
      setError("Failed to create certificate");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upload Certificate"
        description="Upload a completed certificate and add metadata for tracking"
        actions={
          <Button variant="ghost" size="sm" onClick={() => router.push("/certificates")}>
            <ArrowLeft className="h-4 w-4" />
            <span className="ml-1">Back</span>
          </Button>
        }
      />

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>
      )}

      {/* Step 1: Certificate Type */}
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-medium text-gray-900">
          1. Certificate Type <span className="text-red-500">*</span>
        </h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-zinc-400">
          Select the type of certificate you are uploading
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Category filter */}
          <div>
            <label htmlFor="cert-category" className="block text-sm font-medium text-gray-700 mb-1">
              Filter by category
            </label>
            <select
              id="cert-category"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            >
              <option value="">All categories</option>
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {/* Type dropdown */}
          <div className="relative" ref={typeDropdownRef}>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Certificate type <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => setTypeDropdownOpen(!typeDropdownOpen)}
              className={cn(
                "w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                selectedType
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-slate-500 bg-white text-gray-700 hover:border-gray-400"
              )}
            >
              {selectedType ? (
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  {selectedLabel}
                </span>
              ) : (
                <span className="text-gray-500 dark:text-zinc-400">Select a certificate type...</span>
              )}
            </button>

            {typeDropdownOpen && (
              <div className="absolute z-20 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg max-h-80 overflow-y-auto">
                {filteredTypes.map((type) => {
                  const cat = CERT_TYPE_CATEGORY[type];
                  const isSelected = type === selectedType;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        setSelectedType(type);
                        setTypeDropdownOpen(false);
                        // Auto-suggest validUntil based on the new type
                        const suggested = suggestValidUntil(type, inspectionDate);
                        if (suggested) setValidUntil(suggested);
                      }}
                      className={cn(
                        "w-full px-3 py-2.5 text-left text-sm transition-colors",
                        isSelected
                          ? CATEGORY_ACTIVE_COLORS[cat]
                          : "hover:bg-gray-50",
                        "border-b border-gray-100 last:border-0"
                      )}
                    >
                      <div className="font-medium text-gray-900">
                        {CERT_TYPE_LABELS[type]}
                      </div>
                      <div className="mt-0.5 text-xs text-gray-500 dark:text-zinc-400">
                        {CATEGORY_LABELS[cat]}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Selected type badge */}
        {selectedType && (
          <div className="mt-3">
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-3 py-1 text-sm font-medium",
                CATEGORY_COLORS[CERT_TYPE_CATEGORY[selectedType]]
              )}
            >
              {CATEGORY_LABELS[CERT_TYPE_CATEGORY[selectedType]]}
            </span>
          </div>
        )}
      </Card>

      {/* Step 2: Upload File */}
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-medium text-gray-900">
          2. Certificate File <span className="text-red-500">*</span>
        </h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-zinc-400">
          Upload the completed certificate (PDF, JPEG, PNG, or WebP, max 20MB)
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_FILE_TYPES}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              if (file.size > 20 * 1024 * 1024) {
                setError("File must be under 20MB");
                return;
              }
              setUploadFile(file);
              setError(null);
            }
          }}
        />

        {uploadFile ? (
          <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <FileText className="h-8 w-8 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-emerald-900 truncate">
                {uploadFile.name}
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400">
                {(uploadFile.size / 1024).toFixed(0)} KB
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUploadFile(null)}
              className="shrink-0 rounded-full p-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-500 p-8 transition-colors cursor-pointer hover:border-emerald-400 hover:bg-emerald-50/50"
          >
            <Upload className="h-10 w-10 text-gray-400" />
            <span className="mt-3 block text-sm font-medium text-gray-700">
              Click to select a file
            </span>
            <span className="mt-1 block text-xs text-gray-500 dark:text-zinc-400">
              PDF, JPEG, PNG, or WebP — max 20MB
            </span>
          </button>
        )}
      </Card>

      {/* Step 3: Details */}
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-medium text-gray-900">3. Details</h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-zinc-400">
          Add metadata to help track and find this certificate
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Inspection Date */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Inspection / Issue Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={inspectionDate}
              onChange={(e) => {
                const newDate = e.target.value;
                setInspectionDate(newDate);
                // Re-suggest validUntil when inspection date changes
                if (selectedType) {
                  const suggested = suggestValidUntil(selectedType, newDate);
                  if (suggested) setValidUntil(suggested);
                }
              }}
              className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
          </div>

          {/* Valid Until */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Valid Until
            </label>
            <input
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
            {selectedType && DEFAULT_VALIDITY_DAYS[selectedType] && (
              <p className="mt-1 text-xs text-gray-500 dark:text-zinc-400">
                Auto-suggested: {DEFAULT_VALIDITY_DAYS[selectedType]} days from inspection date
              </p>
            )}
          </div>

          {/* Custom Label */}
          <div>
            <label className="block text-sm font-medium text-gray-700">
              Custom Label
            </label>
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="e.g. 42 Elm Street — annual gas safety"
              className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
            />
          </div>

          {/* Client */}
          <div>
            <label htmlFor="cert-client" className="block text-sm font-medium text-gray-700">
              Client
            </label>
            <select
              id="cert-client"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              disabled={clientsLoading}
              className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600 disabled:bg-gray-50"
            >
              <option value="">
                {clientsLoading ? "Loading clients..." : "No client"}
              </option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName || c.name}
                  {c.companyName && c.name ? ` (${c.name})` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Property address */}
        <div className="mt-6">
          <h3 className="text-sm font-medium text-gray-700 mb-3">
            Property Address <span className="text-gray-500 dark:text-zinc-400 font-normal">(optional)</span>
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <input
                type="text"
                value={propertyAddressLine1}
                onChange={(e) => setPropertyAddressLine1(e.target.value)}
                placeholder="Address line 1"
                className="block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>
            <div className="sm:col-span-2">
              <input
                type="text"
                value={propertyAddressLine2}
                onChange={(e) => setPropertyAddressLine2(e.target.value)}
                placeholder="Address line 2"
                className="block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>
            <div>
              <input
                type="text"
                value={propertyCity}
                onChange={(e) => setPropertyCity(e.target.value)}
                placeholder="City / Town"
                className="block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>
            <div>
              <input
                type="text"
                value={propertyPostcode}
                onChange={(e) => setPropertyPostcode(e.target.value)}
                placeholder="Postcode"
                className="block w-full rounded-lg border border-slate-500 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Submit */}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={() => router.push("/certificates")}>
          Cancel
        </Button>
        <Button
          variant="primary"
          onClick={handleSubmit}
          disabled={loading || !selectedType || !uploadFile}
        >
          {loading ? "Uploading..." : "Upload Certificate"}
        </Button>
      </div>
    </div>
  );
}
