import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { saveAttachmentFile, deleteAttachmentFile } from "@/server/storage";
import { sniffMimeType } from "@/lib/sniff";
import { sanitizeFilename } from "@/lib/files";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Compliance Certificates — dual-mode: generate from templates OR upload existing
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CertificateType =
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

export type CertificateStatus = "DRAFT" | "COMPLETED" | "ARCHIVED";
export type CertificateSource = "GENERATED" | "UPLOADED";

export interface CertificateDto {
  id: string;
  businessId: string;
  clientId: string | null;
  quotationId: string | null;
  certificateType: CertificateType;
  certificateNumber: string;
  customLabel: string | null;
  status: CertificateStatus;
  source: CertificateSource;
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

export interface CreateCertificateInput {
  clientId?: string;
  quotationId?: string;
  certificateType: CertificateType;
  customLabel?: string;
  inspectionDate: string;
  validUntil?: string;
  propertyAddressLine1?: string;
  propertyAddressLine2?: string;
  propertyCity?: string;
  propertyPostcode?: string;
  dataJson?: Record<string, unknown>;
}

export interface UpdateCertificateInput {
  clientId?: string | null;
  quotationId?: string | null;
  customLabel?: string | null;
  status?: CertificateStatus;
  inspectionDate?: string;
  validUntil?: string | null;
  propertyAddressLine1?: string | null;
  propertyAddressLine2?: string | null;
  propertyCity?: string | null;
  propertyPostcode?: string | null;
  dataJson?: Record<string, unknown>;
}

export interface ListCertificatesOpts {
  q?: string;
  type?: CertificateType;
  status?: CertificateStatus;
  clientId?: string;
  expiringWithinDays?: number;
  take?: number;
  skip?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MAX_CERTIFICATE_BYTES = 20 * 1024 * 1024; // 20 MB
export const ALLOWED_CERT_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// Certificate number prefix mapping
const CERT_PREFIX: Record<CertificateType, string> = {
  // Gas & Oil
  CP12: "CP12",
  CP14: "CP14",
  BOILER_INSTALL: "BI",
  BOILER_SERVICE: "BS",
  COMMERCIAL_GAS: "CG",
  OIL_INSTALL: "CD10",
  OIL_SERVICE: "CD11",
  OIL_LANDLORD: "CD12",
  OIL_WARNING: "CD14",
  // Electrical
  EICR: "EICR",
  EIC: "EIC",
  MINOR_WORKS: "MW",
  PAT: "PAT",
  DANGER_NOTICE: "DN",
  EV_CHARGER: "EV",
  SOLAR_PV: "PV",
  // Fire Safety
  FIRE_ALARM: "FA",
  EMERGENCY_LIGHT: "EL",
  FIRE_RISK: "FRA",
  // Safety & Access
  LEGIONELLA: "LEG",
  RISK_ASSESSMENT: "RA",
  METHOD_STATEMENT: "MS",
  ASBESTOS: "ASB",
  PASMA: "PAS",
  IPAF: "IPAF",
  CSCS: "CSCS",
  // Water & Environmental
  WATER_REGS: "WR",
  F_GAS: "FG",
  // Renewables & Energy
  MCS: "MCS",
  EPC: "EPC",
  // Catch-all
  UPLOAD: "CERT",
};

// Default validity periods by type (in days)
const DEFAULT_VALIDITY_DAYS: Partial<Record<CertificateType, number>> = {
  // Gas & Oil
  CP12: 365, // 12 months (legal requirement for landlords)
  CP14: 365, // 12 months
  BOILER_INSTALL: 365, // 12 months warranty/commissioning
  BOILER_SERVICE: 365, // 12 months annual service
  COMMERCIAL_GAS: 365, // 12 months annual inspection
  OIL_INSTALL: 365, // 12 months
  OIL_SERVICE: 365, // 12 months annual service
  OIL_LANDLORD: 365, // 12 months (landlord requirement)
  OIL_WARNING: 365, // 12 months
  // Electrical
  EICR: 1825, // 5 years (legal requirement for landlords)
  EIC: 3650, // 10 years (recommended re-test interval)
  MINOR_WORKS: 3650, // 10 years
  PAT: 365, // 12 months (recommended)
  DANGER_NOTICE: 365, // 12 months
  EV_CHARGER: 3650, // 10 years
  SOLAR_PV: 3650, // 10 years
  // Fire Safety
  FIRE_ALARM: 365, // 12 months annual inspection
  EMERGENCY_LIGHT: 365, // 12 months annual test
  FIRE_RISK: 365, // 12 months (recommended annual review)
  // Safety & Access
  LEGIONELLA: 730, // 2 years
  RISK_ASSESSMENT: 365, // 12 months
  METHOD_STATEMENT: 365, // 12 months
  ASBESTOS: 365, // 12 months (annual re-inspection)
  PASMA: 1095, // 3 years (PASMA card validity)
  IPAF: 1095, // 3 years (IPAF card validity)
  CSCS: 365, // 12 months (card validity varies)
  // Water & Environmental
  WATER_REGS: 3650, // 10 years (ongoing compliance)
  F_GAS: 1825, // 5 years (F-Gas certification)
  // Renewables & Energy
  MCS: 3650, // 10 years (MCS warranty/certification)
  EPC: 3650, // 10 years (legal requirement)
};

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

function serializeCertificate(row: {
  id: string;
  businessId: string;
  clientId: string | null;
  quotationId: string | null;
  certificateType: string;
  certificateNumber: string;
  customLabel: string | null;
  status: string;
  source: string;
  inspectionDate: Date;
  validUntil: Date | null;
  propertyAddressLine1: string | null;
  propertyAddressLine2: string | null;
  propertyCity: string | null;
  propertyPostcode: string | null;
  dataJson: string;
  engineerName: string | null;
  engineerSignature: string | null;
  engineerSignedAt: Date | null;
  engineerRegNumber: string | null;
  engineerIdCardNumber: string | null;
  pdfPath: string | null;
  originalFileName: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}): CertificateDto {
  let data: Record<string, unknown> = {};
  if (row.dataJson) {
    try {
      data = JSON.parse(row.dataJson) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  return {
    id: row.id,
    businessId: row.businessId,
    clientId: row.clientId,
    quotationId: row.quotationId,
    certificateType: row.certificateType as CertificateType,
    certificateNumber: row.certificateNumber,
    customLabel: row.customLabel,
    status: row.status as CertificateStatus,
    source: row.source as CertificateSource,
    inspectionDate: row.inspectionDate.toISOString(),
    validUntil: row.validUntil?.toISOString() ?? null,
    propertyAddressLine1: row.propertyAddressLine1,
    propertyAddressLine2: row.propertyAddressLine2,
    propertyCity: row.propertyCity,
    propertyPostcode: row.propertyPostcode,
    dataJson: data,
    engineerName: row.engineerName,
    engineerSignature: row.engineerSignature,
    engineerSignedAt: row.engineerSignedAt?.toISOString() ?? null,
    engineerRegNumber: row.engineerRegNumber,
    engineerIdCardNumber: row.engineerIdCardNumber,
    pdfPath: row.pdfPath,
    originalFileName: row.originalFileName,
    mimeType: row.mimeType,
    fileSizeBytes: row.fileSizeBytes,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Certificate Number Generation
// ---------------------------------------------------------------------------

export async function generateCertificateNumber(
  businessId: string,
  type: CertificateType,
): Promise<string> {
  return generateCertificateNumberTx(db, businessId, type);
}

async function generateCertificateNumberTx(
  tx: { business: { findUnique: typeof db.business.findUnique; update: typeof db.business.update } },
  businessId: string,
  type: CertificateType,
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = CERT_PREFIX[type] ?? "CERT";

  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { certSeq: true },
  });
  if (!business) throw new ApiError("Business not found", 404);

  const nextSeq = business.certSeq + 1;

  await tx.business.update({
    where: { id: businessId },
    data: { certSeq: nextSeq },
  });

  return `${prefix}-${String(nextSeq).padStart(5, "0")}-${year}`;
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export async function createCertificate(
  businessId: string,
  ownerId: string,
  input: CreateCertificateInput,
): Promise<CertificateDto> {
  const inspectionDate = new Date(input.inspectionDate);
  if (Number.isNaN(inspectionDate.getTime())) {
    throw new ApiError("Invalid inspection date", 400);
  }

  // Auto-set validUntil if not provided and type has a default
  let validUntil: Date | null = null;
  if (input.validUntil) {
    validUntil = new Date(input.validUntil);
    if (Number.isNaN(validUntil.getTime())) {
      throw new ApiError("Invalid expiry date", 400);
    }
  } else if (DEFAULT_VALIDITY_DAYS[input.certificateType]) {
    validUntil = new Date(inspectionDate);
    validUntil.setDate(
      validUntil.getDate() + DEFAULT_VALIDITY_DAYS[input.certificateType]!,
    );
  }

  const cert = await db.$transaction(async (tx) => {
    if (input.clientId) {
      const client = await tx.client.findFirst({ where: { id: input.clientId, businessId, deletedAt: null } });
      if (!client) throw new ApiError("Client not found", 404);
    }
    if (input.quotationId) {
      const quotation = await tx.quotation.findFirst({ where: { id: input.quotationId, businessId } });
      if (!quotation) throw new ApiError("Quotation not found", 404);
    }

    const certificateNumber = await generateCertificateNumberTx(tx, businessId, input.certificateType);

    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: { organizationId: true },
    });

    return tx.certificate.create({
      data: {
        businessId,
        organizationId: business?.organizationId ?? "",
        clientId: input.clientId || null,
        quotationId: input.quotationId || null,
        certificateType: input.certificateType,
        certificateNumber,
        customLabel: input.customLabel || null,
        status: "DRAFT",
        source: "GENERATED",
        inspectionDate,
        validUntil,
        propertyAddressLine1: input.propertyAddressLine1 || null,
        propertyAddressLine2: input.propertyAddressLine2 || null,
        propertyCity: input.propertyCity || null,
        propertyPostcode: input.propertyPostcode || null,
        dataJson: JSON.stringify(input.dataJson ?? {}),
        createdById: ownerId,
      },
    });
  });

  log("info", "certificate.created", {
    businessId,
    certificateId: cert.id,
    type: input.certificateType,
  });

  return serializeCertificate(cert);
}

export async function updateCertificate(
  businessId: string,
  certId: string,
  input: UpdateCertificateInput,
): Promise<CertificateDto> {
  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.certificate.findFirst({
      where: { id: certId, businessId },
    });
    if (!existing) throw new ApiError("Certificate not found", 404);

    const data: Record<string, unknown> = {};

    if (input.clientId !== undefined) {
      if (input.clientId) {
        const client = await tx.client.findFirst({ where: { id: input.clientId, businessId, deletedAt: null } });
        if (!client) throw new ApiError("Client not found", 404);
        data.clientId = input.clientId;
      } else {
        data.clientId = null;
      }
    }
    if (input.quotationId !== undefined) {
      if (input.quotationId) {
        const quotation = await tx.quotation.findFirst({ where: { id: input.quotationId, businessId } });
        if (!quotation) throw new ApiError("Quotation not found", 404);
        data.quotationId = input.quotationId;
      } else {
        data.quotationId = null;
      }
    }
    if (input.customLabel !== undefined) data.customLabel = input.customLabel || null;
    if (input.status !== undefined) data.status = input.status;
    if (input.inspectionDate !== undefined) {
      const d = new Date(input.inspectionDate);
      if (Number.isNaN(d.getTime())) throw new ApiError("Invalid inspection date", 400);
      data.inspectionDate = d;
    }
    if (input.validUntil !== undefined) {
      if (input.validUntil) {
        const d = new Date(input.validUntil);
        if (Number.isNaN(d.getTime())) throw new ApiError("Invalid expiry date", 400);
        data.validUntil = d;
      } else {
        data.validUntil = null;
      }
    }
    if (input.propertyAddressLine1 !== undefined) data.propertyAddressLine1 = input.propertyAddressLine1 || null;
    if (input.propertyAddressLine2 !== undefined) data.propertyAddressLine2 = input.propertyAddressLine2 || null;
    if (input.propertyCity !== undefined) data.propertyCity = input.propertyCity || null;
    if (input.propertyPostcode !== undefined) data.propertyPostcode = input.propertyPostcode || null;
    if (input.dataJson !== undefined) data.dataJson = JSON.stringify(input.dataJson);

    return tx.certificate.update({
      where: { id: certId },
      data,
    });
  });

  return serializeCertificate(updated);
}

export async function deleteCertificate(
  businessId: string,
  certId: string,
): Promise<void> {
  const existing = await db.certificate.findFirst({
    where: { id: certId, businessId },
  });
  if (!existing) throw new ApiError("Certificate not found", 404);
  if (existing.status !== "DRAFT") {
    throw new ApiError("Only draft certificates can be deleted", 409);
  }

  // Delete stored file if present
  if (existing.pdfPath) {
    await deleteAttachmentFile(existing.pdfPath).catch(() => {});
  }

  await db.certificate.delete({ where: { id: certId } });

  log("info", "certificate.deleted", { businessId, certificateId: certId });
}

export async function getCertificate(
  businessId: string,
  certId: string,
): Promise<CertificateDto> {
  const cert = await db.certificate.findFirst({
    where: { id: certId, businessId },
  });
  if (!cert) throw new ApiError("Certificate not found", 404);
  return serializeCertificate(cert);
}

export async function listCertificates(
  businessId: string,
  opts: ListCertificatesOpts = {},
): Promise<{ items: CertificateDto[]; total: number }> {
  // AP-02: clamp pagination — align with listClients/listInvoices (max 100)
  const take = Math.min(Math.max(opts.take ?? 50, 1), 100);
  const skip = Math.max(opts.skip ?? 0, 0);

  const where: Record<string, unknown> = { businessId };

  if (opts.type) where.certificateType = opts.type;
  if (opts.status) where.status = opts.status;
  if (opts.clientId) where.clientId = opts.clientId;

  // Expiring within N days
  if (opts.expiringWithinDays !== undefined) {
    const now = new Date();
    const deadline = new Date(now);
    deadline.setDate(deadline.getDate() + opts.expiringWithinDays);
    where.validUntil = { not: null, lte: deadline, gte: now };
  }

  // Text search on certificate number or custom label
  if (opts.q) {
    where.OR = [
      { certificateNumber: { contains: opts.q } },
      { customLabel: { contains: opts.q } },
    ];
  }

  const [rows, total] = await Promise.all([
    db.certificate.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      skip,
    }),
    db.certificate.count({ where }),
  ]);

  return { items: rows.map(serializeCertificate), total };
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

export async function uploadCertificate(
  businessId: string,
  ownerId: string,
  file: { buffer: Buffer; originalFileName: string },
  metadata: {
    clientId?: string;
    certificateType: CertificateType;
    customLabel?: string;
    inspectionDate: string;
    validUntil?: string;
    propertyAddressLine1?: string;
    propertyAddressLine2?: string;
    propertyCity?: string;
    propertyPostcode?: string;
    dataJson?: Record<string, unknown>;
  },
): Promise<CertificateDto> {
  // Validate file size
  if (file.buffer.length > MAX_CERTIFICATE_BYTES) {
    throw new ApiError("File too large (max 20MB)", 413);
  }

  // §12 FU-01: the type check derives from content, never the client's declared
  // MIME (the multipart part Content-Type is attacker-controlled — the earlier
  // F14 fix only covered [id]/upload, leaving certificates/create trusting it).
  // The sniffed value is what gets stored and later served.
  const sniffedMime = sniffMimeType(file.buffer);
  if (!sniffedMime || !ALLOWED_CERT_MIME_TYPES.has(sniffedMime)) {
    throw new ApiError("Invalid file type. Allowed: PDF, JPEG, PNG, WebP", 400);
  }

  const certificateNumber = await generateCertificateNumber(
    businessId,
    metadata.certificateType,
  );

  const inspectionDate = new Date(metadata.inspectionDate);
  if (Number.isNaN(inspectionDate.getTime())) {
    throw new ApiError("Invalid inspection date", 400);
  }

  let validUntil: Date | null = null;
  if (metadata.validUntil) {
    validUntil = new Date(metadata.validUntil);
    if (Number.isNaN(validUntil.getTime())) {
      throw new ApiError("Invalid expiry date", 400);
    }
  } else if (DEFAULT_VALIDITY_DAYS[metadata.certificateType]) {
    validUntil = new Date(inspectionDate);
    validUntil.setDate(
      validUntil.getDate() + DEFAULT_VALIDITY_DAYS[metadata.certificateType]!,
    );
  }

  // Save file to storage (extension from the sniffed MIME — FU-02)
  const pdfPath = await saveAttachmentFile(
    businessId,
    "certificates",
    file.originalFileName,
    file.buffer,
    sniffedMime,
  );

  const orgId = (
    await db.business.findUnique({
      where: { id: businessId },
      select: { organizationId: true },
    })
  )?.organizationId ?? "";

  const cert = await db.certificate.create({
    data: {
      businessId,
      organizationId: orgId,
      clientId: metadata.clientId || null,
      certificateType: metadata.certificateType,
      certificateNumber,
      customLabel: metadata.customLabel || null,
      status: "COMPLETED",
      source: "UPLOADED",
      inspectionDate,
      validUntil,
      propertyAddressLine1: metadata.propertyAddressLine1 || null,
      propertyAddressLine2: metadata.propertyAddressLine2 || null,
      propertyCity: metadata.propertyCity || null,
      propertyPostcode: metadata.propertyPostcode || null,
      dataJson: JSON.stringify(metadata.dataJson ?? {}),
      pdfPath,
      originalFileName: sanitizeFilename(file.originalFileName),
      mimeType: sniffedMime,
      fileSizeBytes: file.buffer.length,
      createdById: ownerId,
    },
  });

  log("info", "certificate.uploaded", {
    businessId,
    certificateId: cert.id,
    type: metadata.certificateType,
    fileName: file.originalFileName,
  });

  return serializeCertificate(cert);
}

// ---------------------------------------------------------------------------
// Engineer Sign-off
// ---------------------------------------------------------------------------

export async function signCertificate(
  businessId: string,
  certId: string,
  input: {
    name: string;
    signatureDataUrl: string;
    regNumber?: string;
    idCardNumber?: string;
  },
): Promise<CertificateDto> {
  if (!input.name.trim()) throw new ApiError("Engineer name is required", 400);
  if (!input.signatureDataUrl) throw new ApiError("Signature is required", 400);

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.certificate.findFirst({
      where: { id: certId, businessId },
    });
    if (!existing) throw new ApiError("Certificate not found", 404);

    return tx.certificate.update({
      where: { id: certId },
      data: {
        engineerName: input.name.trim(),
        engineerSignature: input.signatureDataUrl,
        engineerSignedAt: new Date(),
        engineerRegNumber: input.regNumber?.trim() || null,
        engineerIdCardNumber: input.idCardNumber?.trim() || null,
        status: "COMPLETED",
      },
    });
  });

  log("info", "certificate.signed", {
    businessId,
    certificateId: certId,
    engineerName: input.name.trim(),
  });

  return serializeCertificate(updated);
}

// ---------------------------------------------------------------------------
// File Upload to Existing Certificate
// ---------------------------------------------------------------------------

export async function attachFileToCertificate(
  businessId: string,
  certId: string,
  file: { buffer: Buffer; originalFileName: string },
): Promise<CertificateDto> {
  // Validate file size
  if (file.buffer.length > MAX_CERTIFICATE_BYTES) {
    throw new ApiError("File too large (max 20MB)", 413);
  }

  // §12 FU-01: content-sniffed type validation — same trust boundary as
  // uploadCertificate; the caller's declared MIME is never used.
  const sniffedMime = sniffMimeType(file.buffer);
  if (!sniffedMime || !ALLOWED_CERT_MIME_TYPES.has(sniffedMime)) {
    throw new ApiError("Invalid file type. Allowed: PDF, JPEG, PNG, WebP", 400);
  }

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.certificate.findFirst({
      where: { id: certId, businessId },
    });
    if (!existing) throw new ApiError("Certificate not found", 404);

    // Delete old file if present
    if (existing.pdfPath) {
      await deleteAttachmentFile(existing.pdfPath).catch(() => {});
    }

    // Save new file to storage (extension from the sniffed MIME — FU-02)
    const pdfPath = await saveAttachmentFile(
      businessId,
      "certificates",
      file.originalFileName,
      file.buffer,
      sniffedMime,
    );

    return tx.certificate.update({
      where: { id: certId },
      data: {
        pdfPath,
        originalFileName: sanitizeFilename(file.originalFileName),
        mimeType: sniffedMime,
        fileSizeBytes: file.buffer.length,
        source: existing.source === "GENERATED" ? "GENERATED" : "UPLOADED",
      },
    });
  });

  log("info", "certificate.file_attached", {
    businessId,
    certificateId: certId,
    fileName: file.originalFileName,
  });

  return serializeCertificate(updated);
}

// ---------------------------------------------------------------------------
// Expiry Tracking
// ---------------------------------------------------------------------------

export async function getExpiringCertificates(
  businessId: string,
  withinDays: number = 30,
): Promise<CertificateDto[]> {
  const now = new Date();
  const deadline = new Date(now);
  deadline.setDate(deadline.getDate() + withinDays);

  const certs = await db.certificate.findMany({
    where: {
      businessId,
      validUntil: { not: null, lte: deadline, gte: now },
      status: { not: "ARCHIVED" },
    },
    orderBy: { validUntil: "asc" },
  });

  return certs.map(serializeCertificate);
}

export async function getExpiredCertificates(
  businessId: string,
): Promise<CertificateDto[]> {
  const now = new Date();

  const certs = await db.certificate.findMany({
    where: {
      businessId,
      validUntil: { not: null, lt: now },
      status: { not: "ARCHIVED" },
    },
    orderBy: { validUntil: "asc" },
  });

  return certs.map(serializeCertificate);
}

export async function getCertificateSummary(businessId: string) {
  const now = new Date();
  const thirtyDays = new Date(now);
  thirtyDays.setDate(thirtyDays.getDate() + 30);

  const [total, active, expiring, expired, byType] = await Promise.all([
    db.certificate.count({ where: { businessId } }),
    db.certificate.count({
      where: {
        businessId,
        status: { not: "ARCHIVED" },
        OR: [
          { validUntil: null },
          { validUntil: { gte: now } },
        ],
      },
    }),
    db.certificate.count({
      where: {
        businessId,
        validUntil: { not: null, lte: thirtyDays, gte: now },
        status: { not: "ARCHIVED" },
      },
    }),
    db.certificate.count({
      where: {
        businessId,
        validUntil: { not: null, lt: now },
        status: { not: "ARCHIVED" },
      },
    }),
    db.certificate.groupBy({
      by: ["certificateType"],
      where: { businessId },
      _count: true,
    }),
  ]);

  return {
    total,
    active,
    expiring,
    expired,
    byType: byType.map((g) => ({
      type: g.certificateType as CertificateType,
      count: g._count,
    })),
  };
}

// ---------------------------------------------------------------------------
// Pre-fill from Quotation
// ---------------------------------------------------------------------------

export async function prefillFromQuotation(
  businessId: string,
  quotationId: string,
  type: CertificateType,
): Promise<Partial<CreateCertificateInput>> {
  const quote = await db.quotation.findFirst({
    where: { id: quotationId, businessId },
    include: { client: true },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  return {
    clientId: quote.clientId ?? undefined,
    quotationId: quote.id,
    certificateType: type,
    inspectionDate: new Date().toISOString().split("T")[0],
    propertyAddressLine1: quote.siteAddressLine1 ?? undefined,
    propertyAddressLine2: quote.siteAddressLine2 ?? undefined,
    propertyCity: quote.siteCity ?? undefined,
    propertyPostcode: quote.sitePostcode ?? undefined,
  };
}
