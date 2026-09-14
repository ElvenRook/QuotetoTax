import "server-only";

import { z } from "zod";
import { db } from "@/server/db";
import { parseDate } from "@/lib/import-engine/dates";
import { validateStatus, CERTIFICATE_STATUSES } from "@/lib/import-engine/validators";
import type { RowError } from "@/lib/import-engine/types";
import type { CertificateType } from "@prisma/client";

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------

export const certificateImportSchema = z.object({
  certificate_type: z.string().min(1, "Certificate type is required"),
  certificate_number: z.string().min(1, "Certificate number is required"),
  inspection_date: z.string().min(1, "Inspection date is required"),
  valid_until: z.string().optional().default(""),
  property_address: z.string().optional().default(""),
  client_name: z.string().optional().default(""),
  engineer_name: z.string().optional().default(""),
  status: z.string().optional().default(""),
});

export type CertificateImportRow = z.infer<typeof certificateImportSchema>;

// ---------------------------------------------------------------------------
// Valid certificate types (Prisma enum values)
// ---------------------------------------------------------------------------

const VALID_CERT_TYPES: readonly string[] = [
  "CP12", "CP14", "BOILER_INSTALL", "BOILER_SERVICE", "COMMERCIAL_GAS",
  "OIL_INSTALL", "OIL_SERVICE", "OIL_LANDLORD", "OIL_WARNING",
  "EICR", "EIC", "MINOR_WORKS", "PAT", "DANGER_NOTICE", "EV_CHARGER", "SOLAR_PV",
  "FIRE_ALARM", "EMERGENCY_LIGHT", "FIRE_RISK",
  "LEGIONELLA", "RISK_ASSESSMENT", "METHOD_STATEMENT", "ASBESTOS", "PASMA", "IPAF", "CSCS",
  "WATER_REGS", "F_GAS",
  "MCS", "EPC",
  "UPLOAD",
] as const;

// Map common display names to enum values
const CERT_TYPE_ALIASES: Record<string, string> = {
  "gas safety": "CP12",
  "gas certificate": "CP12",
  "cp12": "CP12",
  "eicr": "EICR",
  "electrical installation condition report": "EICR",
  "electrical certificate": "EICR",
  "pat test": "PAT",
  "pat testing": "PAT",
  "pat certificate": "PAT",
  "portable appliance test": "PAT",
  "fire alarm certificate": "FIRE_ALARM",
  "fire alarm": "FIRE_ALARM",
  "emergency lighting": "EMERGENCY_LIGHT",
  "emergency light certificate": "EMERGENCY_LIGHT",
  "fire risk assessment": "FIRE_RISK",
  "legionella assessment": "LEGIONELLA",
  "legionella certificate": "LEGIONELLA",
  "epc": "EPC",
  "energy performance certificate": "EPC",
  "mcs": "MCS",
  "solar certificate": "MCS",
  "ev charger": "EV_CHARGER",
  "ev charger certificate": "EV_CHARGER",
  "boiler service": "BOILER_SERVICE",
  "boiler install": "BOILER_INSTALL",
  "oil service": "OIL_SERVICE",
  "oil install": "OIL_INSTALL",
  "minor works": "MINOR_WORKS",
  "minor works certificate": "MINOR_WORKS",
  "danger notice": "DANGER_NOTICE",
  "asbestos": "ASBESTOS",
  "pasma": "PASMA",
  "ipaf": "IPAF",
  "cscs": "CSCS",
  "water regulations": "WATER_REGS",
  "f gas": "F_GAS",
  "f-gas": "F_GAS",
};

function resolveCertType(raw: string): CertificateType | null {
  const trimmed = raw.trim();
  // Direct match
  if (VALID_CERT_TYPES.includes(trimmed)) return trimmed as CertificateType;
  // Alias match
  const alias = CERT_TYPE_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias as CertificateType;
  return null;
}

// ---------------------------------------------------------------------------
// Import handler
// ---------------------------------------------------------------------------

export interface CertificateImportResult {
  imported: number;
  skippedExisting: number;
  errors: RowError[];
}

/**
 * Import certificates from validated CSV rows.
 *
 * Deduplication: case-insensitive certificate number match.
 * Client name is matched against existing clients (not creating placeholders).
 * Certificate numbers use the user-provided number (not auto-generated).
 */
export async function importCertificates(
  businessId: string,
  userId: string,
  rows: Record<string, string>[],
): Promise<CertificateImportResult> {
  // Resolve organizationId from business
  const biz = await db.business.findUnique({
    where: { id: businessId },
    select: { organizationId: true },
  });
  const organizationId = biz?.organizationId ?? "";

  // Load existing certificate numbers for dedup
  const existing = await db.certificate.findMany({
    where: { businessId },
    select: { certificateNumber: true },
  });
  const existingNumbers = new Set(
    existing.map((c) => c.certificateNumber.trim().toUpperCase()),
  );

  // Pre-load clients for name → ID mapping
  const clients = await db.client.findMany({
    where: { businessId, deletedAt: null },
    select: { id: true, name: true, companyName: true },
  });
  const clientByName = new Map<string, string>();
  for (const c of clients) {
    if (c.name) clientByName.set(c.name.trim().toLowerCase(), c.id);
    if (c.companyName) clientByName.set(c.companyName.trim().toLowerCase(), c.id);
  }

  const toCreate: {
    businessId: string;
    organizationId: string;
    clientId: string | null;
    certificateType: CertificateType;
    certificateNumber: string;
    status: "DRAFT" | "COMPLETED" | "ARCHIVED";
    inspectionDate: Date;
    validUntil: Date | null;
    propertyAddressLine1: string | null;
    propertyCity: string | null;
    engineerName: string | null;
    createdById: string;
  }[] = [];

  let skippedExisting = 0;
  const errors: RowError[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = i + 2;

    const parsed = certificateImportSchema.safeParse(row);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        row: rowNum,
        column: String(issue.path[0] ?? "_row"),
        message: issue.message,
        value: String(row[String(issue.path[0])] ?? ""),
      });
      continue;
    }

    const data = parsed.data;

    // Resolve certificate type
    const certType = resolveCertType(data.certificate_type);
    if (!certType) {
      errors.push({
        row: rowNum,
        column: "certificate_type",
        message: `"${data.certificate_type}" is not a valid certificate type`,
        value: data.certificate_type,
      });
      continue;
    }

    // Parse inspection date
    const inspectionDateStr = parseDate(data.inspection_date);
    if (!inspectionDateStr) {
      errors.push({ row: rowNum, column: "inspection_date", message: `"${data.inspection_date}" is not a valid date`, value: data.inspection_date });
      continue;
    }
    const inspectionDate = new Date(inspectionDateStr + "T00:00:00Z");

    // Parse valid until (optional)
    let validUntil: Date | null = null;
    if (data.valid_until) {
      const validUntilStr = parseDate(data.valid_until);
      if (!validUntilStr) {
        errors.push({ row: rowNum, column: "valid_until", message: `"${data.valid_until}" is not a valid date`, value: data.valid_until });
        continue;
      }
      validUntil = new Date(validUntilStr + "T00:00:00Z");
    }

    // Validate status
    let status: "DRAFT" | "COMPLETED" | "ARCHIVED" = "COMPLETED";
    if (data.status) {
      const s = validateStatus(data.status, CERTIFICATE_STATUSES);
      if (s === "DRAFT" || s === "COMPLETED" || s === "ARCHIVED") {
        status = s;
      } else {
        errors.push({
          row: rowNum,
          column: "status",
          message: `Status must be one of: ${CERTIFICATE_STATUSES.join(", ")}`,
          value: data.status,
        });
        continue;
      }
    }

    // Dedup check
    const certNum = data.certificate_number.trim().toUpperCase();
    if (existingNumbers.has(certNum)) {
      skippedExisting++;
      continue;
    }
    existingNumbers.add(certNum);

    // Resolve client (optional, don't create placeholder)
    let clientId: string | null = null;
    if (data.client_name) {
      const nameKey = data.client_name.trim().toLowerCase();
      clientId = clientByName.get(nameKey) ?? null;
    }

    // Parse property address
    let propertyAddressLine1: string | null = null;
    let propertyCity: string | null = null;
    if (data.property_address) {
      const addrParts = data.property_address.split(",").map((s: string) => s.trim());
      propertyAddressLine1 = addrParts[0] || null;
      propertyCity = addrParts.length > 1 ? addrParts[addrParts.length - 1] : null;
    }

    toCreate.push({
      businessId,
      organizationId,
      clientId,
      certificateType: certType,
      certificateNumber: certNum,
      status,
      inspectionDate,
      validUntil,
      propertyAddressLine1,
      propertyCity,
      engineerName: data.engineer_name?.trim() || null,
      createdById: userId,
    });
  }

  if (toCreate.length > 0) {
    await db.certificate.createMany({ data: toCreate });
  }

  return {
    imported: toCreate.length,
    skippedExisting,
    errors,
  };
}
