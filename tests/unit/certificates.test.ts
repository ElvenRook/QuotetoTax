import { describe, it, expect, vi, beforeEach } from "vitest";

// M-04 — certificate clientId/quotationId tenant validation.

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "test-secret", appUrl: "http://localhost:3000" },
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
  client: { findFirst: vi.fn() },
  quotation: { findFirst: vi.fn() },
  business: { findUnique: vi.fn(), update: vi.fn() },
  certificate: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

import { createCertificate, updateCertificate } from "@/server/certificates";

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation((fn) => fn(dbMock) as never);
});

const existingCert = {
  id: "cert-1",
  businessId: "biz-1",
  clientId: null,
  quotationId: null,
  certificateType: "CP12",
  certificateNumber: "CP12-00001-2026",
  customLabel: null,
  status: "DRAFT",
  source: "GENERATED",
  inspectionDate: new Date("2026-09-01"),
  validUntil: null,
  propertyAddressLine1: null,
  propertyAddressLine2: null,
  propertyCity: null,
  propertyPostcode: null,
  dataJson: "{}",
  engineerName: null,
  engineerSignature: null,
  engineerSignedAt: null,
  engineerRegNumber: null,
  engineerIdCardNumber: null,
  pdfPath: null,
  originalFileName: null,
  mimeType: null,
  fileSizeBytes: null,
  createdById: "user-1",
  createdAt: new Date("2026-09-01"),
  updatedAt: new Date("2026-09-01"),
};

describe("createCertificate — FK tenant validation (M-04)", () => {
  const input = { certificateType: "CP12" as const, inspectionDate: "2026-09-01" };

  it("rejects a clientId that does not belong to the business", async () => {
    vi.mocked(dbMock.client.findFirst).mockResolvedValue(null as never);

    await expect(createCertificate("biz-1", "user-1", { ...input, clientId: "foreign-client" })).rejects.toThrow(
      "Client not found",
    );
    expect(dbMock.client.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign-client", businessId: "biz-1", deletedAt: null },
    });
    expect(dbMock.certificate.create).not.toHaveBeenCalled();
  });

  it("rejects a quotationId that does not belong to the business", async () => {
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null as never);

    await expect(
      createCertificate("biz-1", "user-1", { ...input, quotationId: "foreign-quote" }),
    ).rejects.toThrow("Quotation not found");
    expect(dbMock.certificate.create).not.toHaveBeenCalled();
  });
});

describe("updateCertificate — FK tenant validation (M-04)", () => {
  it("rejects a foreign clientId", async () => {
    vi.mocked(dbMock.certificate.findFirst).mockResolvedValue(existingCert as never);
    vi.mocked(dbMock.client.findFirst).mockResolvedValue(null as never);

    await expect(updateCertificate("biz-1", "cert-1", { clientId: "foreign-client" })).rejects.toThrow(
      "Client not found",
    );
    expect(dbMock.certificate.update).not.toHaveBeenCalled();
  });

  it("rejects a foreign quotationId", async () => {
    vi.mocked(dbMock.certificate.findFirst).mockResolvedValue(existingCert as never);
    vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null as never);

    await expect(updateCertificate("biz-1", "cert-1", { quotationId: "foreign-quote" })).rejects.toThrow(
      "Quotation not found",
    );
    expect(dbMock.certificate.update).not.toHaveBeenCalled();
  });

  it("accepts an own clientId", async () => {
    vi.mocked(dbMock.certificate.findFirst).mockResolvedValue(existingCert as never);
    vi.mocked(dbMock.client.findFirst).mockResolvedValue({ id: "client-own" } as never);
    vi.mocked(dbMock.certificate.update).mockResolvedValue({ ...existingCert, clientId: "client-own" } as never);

    const result = await updateCertificate("biz-1", "cert-1", { clientId: "client-own" });
    expect(result.clientId).toBe("client-own");
    expect(dbMock.certificate.update).toHaveBeenCalledOnce();
  });

  it("allows clearing clientId with null without a lookup", async () => {
    vi.mocked(dbMock.certificate.findFirst).mockResolvedValue(existingCert as never);
    vi.mocked(dbMock.certificate.update).mockResolvedValue(existingCert as never);

    const result = await updateCertificate("biz-1", "cert-1", { clientId: null });
    expect(result.id).toBe("cert-1");
    expect(dbMock.client.findFirst).not.toHaveBeenCalled();
    expect(dbMock.certificate.update).toHaveBeenCalledOnce();
  });
});
