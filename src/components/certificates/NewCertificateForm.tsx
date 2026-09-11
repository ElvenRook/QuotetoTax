"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { FileText, Upload, ArrowLeft, Info } from "lucide-react";
import { PageHeader, Card } from "@/components/ui/display";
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

type CertificateCategory = "gas" | "oil" | "electrical" | "fire" | "safety" | "renewables" | "general";

interface CertificateOption {
  type: CertificateType;
  label: string;
  description: string;
  category: CertificateCategory;
  tier: 2 | 3;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CERTIFICATE_OPTIONS: CertificateOption[] = [
  // Gas & Oil — Tier 2 (dedicated templates)
  { type: "CP12", label: "Gas Safety Certificate (CP12)", description: "Annual gas safety check for landlords", category: "gas", tier: 2 },
  { type: "CP14", label: "Gas Warning Notice (CP14)", description: "Immediate danger notice for gas appliances", category: "gas", tier: 2 },
  { type: "BOILER_INSTALL", label: "Boiler Installation Certificate", description: "Boiler commissioning certificate", category: "gas", tier: 2 },
  { type: "BOILER_SERVICE", label: "Boiler Service Record", description: "Annual boiler maintenance record", category: "gas", tier: 2 },
  { type: "COMMERCIAL_GAS", label: "Commercial Catering Gas Inspection", description: "Commercial kitchen gas appliance inspection", category: "gas", tier: 2 },
  { type: "OIL_INSTALL", label: "Oil Installation Completion (CD/10)", description: "Oil firing installation completion report", category: "oil", tier: 2 },
  { type: "OIL_SERVICE", label: "Oil Service & Commissioning (CD/11)", description: "Oil firing servicing & commissioning report", category: "oil", tier: 2 },
  { type: "OIL_LANDLORD", label: "Landlord Oil Safety Check (CD/12)", description: "Landlord oil installation safety check", category: "oil", tier: 2 },
  { type: "OIL_WARNING", label: "Oil Warning Notice (CD/14)", description: "Oil warning and advice notice", category: "oil", tier: 2 },
  // Electrical — Tier 2
  { type: "EICR", label: "EICR (Electrical Installation Condition Report)", description: "5-yearly electrical safety report (BS 7671)", category: "electrical", tier: 2 },
  { type: "EIC", label: "Electrical Installation Certificate", description: "New installation or major alteration (BS 7671)", category: "electrical", tier: 2 },
  { type: "MINOR_WORKS", label: "Minor Works Certificate", description: "Small electrical installation works (BS 7671)", category: "electrical", tier: 2 },
  { type: "PAT", label: "PAT Test Certificate", description: "Portable appliance testing", category: "electrical", tier: 2 },
  { type: "DANGER_NOTICE", label: "Electrical Danger Notice", description: "Immediate electrical danger notification", category: "electrical", tier: 2 },
  // Electrical — Tier 3 (upload only)
  { type: "EV_CHARGER", label: "EV Charger Installation Certificate", description: "Electric vehicle charger installation (EVEIC)", category: "electrical", tier: 3 },
  { type: "SOLAR_PV", label: "Solar PV Installation Certificate", description: "Solar photovoltaic system installation", category: "renewables", tier: 3 },
  // Fire Safety — Tier 2
  { type: "FIRE_ALARM", label: "Fire Alarm Certificate", description: "Fire detection & alarm system installation/testing", category: "fire", tier: 2 },
  { type: "EMERGENCY_LIGHT", label: "Emergency Lighting Certificate", description: "Emergency lighting installation/testing", category: "fire", tier: 2 },
  { type: "FIRE_RISK", label: "Fire Risk Assessment", description: "Fire safety risk assessment", category: "fire", tier: 2 },
  // Safety & Access — Tier 2
  { type: "LEGIONELLA", label: "Legionella Risk Assessment", description: "Water hygiene risk assessment", category: "safety", tier: 2 },
  { type: "RISK_ASSESSMENT", label: "Generic Risk Assessment", description: "General health & safety risk assessment", category: "safety", tier: 2 },
  { type: "METHOD_STATEMENT", label: "Method Statement", description: "Safe work method statement", category: "safety", tier: 2 },
  // Safety & Access — Tier 3 (upload only)
  { type: "ASBESTOS", label: "Asbestos Management Certificate", description: "Asbestos survey/management/removal", category: "safety", tier: 3 },
  { type: "PASMA", label: "PASMA Certificate", description: "Mobile tower scaffolding competency", category: "safety", tier: 3 },
  { type: "IPAF", label: "IPAF Certificate", description: "Mobile elevating work platform competency", category: "safety", tier: 3 },
  { type: "CSCS", label: "CSCS Card", description: "Construction skills certification", category: "safety", tier: 3 },
  // Water & Environmental — Tier 3 (upload only)
  { type: "WATER_REGS", label: "Water Regulations Certificate", description: "Water regulations compliance (G3/WRAS)", category: "general", tier: 3 },
  { type: "F_GAS", label: "F-Gas Certificate", description: "F-gas refrigerant handling certification", category: "general", tier: 3 },
  // Renewables & Energy — Tier 3 (upload only)
  { type: "MCS", label: "MCS Installation Certificate", description: "Microgeneration certification (renewables)", category: "renewables", tier: 3 },
  { type: "EPC", label: "Energy Performance Certificate", description: "EPC rating assessment", category: "renewables", tier: 3 },
];

const CATEGORY_COLORS: Record<CertificateCategory, string> = {
  gas: "border-amber-200 bg-amber-50 hover:bg-amber-100",
  oil: "border-orange-200 bg-orange-50 hover:bg-orange-100",
  electrical: "border-blue-200 bg-blue-50 hover:bg-blue-100",
  fire: "border-red-200 bg-red-50 hover:bg-red-100",
  safety: "border-yellow-200 bg-yellow-50 hover:bg-yellow-100",
  renewables: "border-green-200 bg-green-50 hover:bg-green-100",
  general: "border-gray-200 bg-gray-50 hover:bg-gray-100",
};

const CATEGORY_ACTIVE_COLORS: Record<CertificateCategory, string> = {
  gas: "border-amber-500 bg-amber-100 ring-2 ring-amber-500",
  oil: "border-orange-500 bg-orange-100 ring-2 ring-orange-500",
  electrical: "border-blue-500 bg-blue-100 ring-2 ring-blue-500",
  fire: "border-red-500 bg-red-100 ring-2 ring-red-500",
  safety: "border-yellow-500 bg-yellow-100 ring-2 ring-yellow-500",
  renewables: "border-green-500 bg-green-100 ring-2 ring-green-500",
  general: "border-gray-500 bg-gray-100 ring-2 ring-gray-500",
};

const CATEGORY_LABELS: Record<CertificateCategory, string> = {
  gas: "Gas & Oil",
  oil: "Oil",
  electrical: "Electrical",
  fire: "Fire Safety",
  safety: "Safety & Access",
  renewables: "Renewables",
  general: "General",
};

const ACCEPTED_FILE_TYPES = ".pdf,.jpg,.jpeg,.png,.webp";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function NewCertificateForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"template" | "upload">("template");
  const [selectedType, setSelectedType] = useState<CertificateType | null>(null);
  const [filterCategory, setFilterCategory] = useState<CertificateCategory | "">("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [inspectionDate, setInspectionDate] = useState(new Date().toISOString().split("T")[0]);
  const [customLabel, setCustomLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = CERTIFICATE_OPTIONS.find((o) => o.type === selectedType);
  const isTier3 = selectedOption?.tier === 3;

  const filteredOptions = filterCategory
    ? CERTIFICATE_OPTIONS.filter((o) => o.category === filterCategory)
    : CERTIFICATE_OPTIONS;

  async function handleSubmit() {
    if (mode === "template" && !selectedType) {
      setError("Please select a certificate type");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (mode === "upload" && uploadFile) {
        const form = new FormData();
        form.append("file", uploadFile);
        form.append("certificateType", "UPLOAD");
        form.append("inspectionDate", inspectionDate);
        if (customLabel) form.append("customLabel", customLabel);
        await clientApi("/api/certificates/create", { method: "POST", body: form });
      } else {
        await clientApi("/api/certificates/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            certificateType: selectedType,
            inspectionDate,
            customLabel: customLabel || undefined,
          }),
        });
      }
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
        title="New Certificate"
        description="Create a certificate from a template or upload an existing one"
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

      {/* Mode selector */}
      <div className="flex gap-4">
        <button
          onClick={() => setMode("template")}
          className={cn(
            "flex-1 rounded-lg border-2 p-4 text-left transition-all",
            mode === "template"
              ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500"
              : "border-gray-200 bg-white hover:border-gray-300"
          )}
        >
          <FileText className="h-6 w-6 text-emerald-600" />
          <div className="mt-2 font-medium text-gray-900">From Template</div>
          <div className="mt-1 text-sm text-gray-500">
            Generate a certificate using industry-standard templates
          </div>
        </button>
        <button
          onClick={() => setMode("upload")}
          className={cn(
            "flex-1 rounded-lg border-2 p-4 text-left transition-all",
            mode === "upload"
              ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500"
              : "border-gray-200 bg-white hover:border-gray-300"
          )}
        >
          <Upload className="h-6 w-6 text-emerald-600" />
          <div className="mt-2 font-medium text-gray-900">Upload Existing</div>
          <div className="mt-1 text-sm text-gray-500">
            Upload a PDF or image of an existing certificate
          </div>
        </button>
      </div>

      {/* Template selection */}
      {mode === "template" && (
        <Card className="p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-lg font-medium text-gray-900">Select Certificate Type</h3>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as CertificateCategory | "")}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="">All Categories</option>
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredOptions.map((opt) => (
              <button
                key={opt.type}
                onClick={() => setSelectedType(opt.type)}
                className={cn(
                  "rounded-lg border-2 p-4 text-left transition-all",
                  selectedType === opt.type
                    ? CATEGORY_ACTIVE_COLORS[opt.category]
                    : CATEGORY_COLORS[opt.category]
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium text-gray-900">{opt.label}</div>
                  {opt.tier === 3 && (
                    <span className="shrink-0 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">
                      Upload Only
                    </span>
                  )}
                </div>
                <div className="mt-1 text-sm text-gray-600">{opt.description}</div>
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Tier 3 info banner */}
      {mode === "template" && isTier3 && (
        <div className="flex gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
          <Info className="h-5 w-5 shrink-0 text-blue-600" />
          <div className="text-sm text-blue-800">
            <p className="font-medium">Upload-only certificate type</p>
            <p className="mt-1">
              This certificate type uses the generic template. Select &quot;Upload Existing&quot; above
              to upload a PDF or image of the official certificate, or create a draft record using
              the form fields below.
            </p>
          </div>
        </div>
      )}

      {/* Upload selection */}
      {mode === "upload" && (
        <Card className="p-6">
          <h3 className="mb-4 text-lg font-medium text-gray-900">Upload Certificate</h3>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setUploadFile(file);
            }}
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 transition-colors cursor-pointer",
              uploadFile
                ? "border-emerald-500 bg-emerald-50"
                : "border-gray-300 hover:border-gray-400 hover:bg-gray-50"
            )}
          >
            <Upload className="h-8 w-8 text-gray-400" />
            {uploadFile ? (
              <div className="mt-2 text-sm font-medium text-emerald-700">{uploadFile.name}</div>
            ) : (
              <>
                <div className="mt-2 text-sm font-medium text-gray-700">Click to select a file</div>
                <div className="mt-1 text-xs text-gray-500">PDF, JPEG, PNG, or WebP (max 20MB)</div>
              </>
            )}
          </div>
        </Card>
      )}

      {/* Common fields */}
      <Card className="p-6">
        <h3 className="mb-4 text-lg font-medium text-gray-900">Details</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-gray-700">Inspection Date *</label>
            <input
              type="date"
              value={inspectionDate}
              onChange={(e) => setInspectionDate(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Custom Label</label>
            <input
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="e.g. Main property boiler service"
              className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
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
          disabled={loading || (mode === "template" && !selectedType) || (mode === "upload" && !uploadFile)}
        >
          {loading ? "Creating..." : "Create Certificate"}
        </Button>
      </div>
    </div>
  );
}
