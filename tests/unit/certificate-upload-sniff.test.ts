import { describe, it, expect, vi, beforeEach } from "vitest";

// §12 FU-01 — certificate upload type checks derive from content sniffing,
// never the client's declared MIME (the multipart part Content-Type is
// attacker-controlled).

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "test-secret", appUrl: "http://localhost:3000" },
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
  business: { findUnique: vi.fn(), update: vi.fn() },
  certificate: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

const storageMock = vi.hoisted(() => ({
  saveAttachmentFile: vi.fn(),
  deleteAttachmentFile: vi.fn(),
}));
vi.mock("@/server/storage", () => storageMock);

import { uploadCertificate, attachFileToCertificate } from "@/server/certificates";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("rest-of-png"),
]);
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n", "ascii");
const HTML = Buffer.from("<html><script>alert(1)</script></html>", "ascii");
const WAV = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0, 0, 0, 0]),
  Buffer.from("WAVE", "ascii"),
]);

const existingCert = {
  id: "cert-1",
  businessId: "biz-1",
  organizationId: "org-1",
  clientId: null,
  quotationId: null,
  certificateType: "CP12",
  certificateNumber: "CP12-00001-2026",
  customLabel: null,
  status: "COMPLETED",
  source: "UPLOADED",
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
  pdfPath: "biz-1/certificates/old.pdf",
  originalFileName: "old.pdf",
  mimeType: "application/pdf",
  fileSizeBytes: 10,
  createdById: "user-1",
  createdAt: new Date("2026-09-01"),
  updatedAt: new Date("2026-09-01"),
};

const metadata = { certificateType: "CP12" as const, inspectionDate: "2026-09-01" };

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation((fn) => fn(dbMock) as never);
});

describe("uploadCertificate — content-sniffed type validation (FU-01)", () => {
  it("rejects an HTML buffer with 400 before touching storage or db", async () => {
    const err = await uploadCertificate(
      "biz-1",
      "user-1",
      { buffer: HTML, originalFileName: "evil.html" },
      metadata,
    ).catch((e: unknown) => e);

    expect(err).toMatchObject({
      name: "ApiError",
      status: 400,
      message: "Invalid file type. Allowed: PDF, JPEG, PNG, WebP",
    });
    expect(storageMock.saveAttachmentFile).not.toHaveBeenCalled();
    expect(dbMock.business.findUnique).not.toHaveBeenCalled();
    expect(dbMock.certificate.create).not.toHaveBeenCalled();
  });

  it("rejects a non-WebP RIFF (WAV) buffer regardless of the declared name", async () => {
    await expect(
      uploadCertificate(
        "biz-1",
        "user-1",
        { buffer: WAV, originalFileName: "audio.webp" },
        metadata,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(storageMock.saveAttachmentFile).not.toHaveBeenCalled();
  });

  it("accepts a PNG buffer and stores the sniffed MIME with a .png path", async () => {
    dbMock.business.findUnique.mockResolvedValue({ certSeq: 0, organizationId: "org-1" } as never);
    dbMock.business.update.mockResolvedValue({} as never);
    storageMock.saveAttachmentFile.mockResolvedValue("biz-1/certificates/abc123.png" as never);
    dbMock.certificate.create.mockResolvedValue({ ...existingCert, pdfPath: "biz-1/certificates/abc123.png" } as never);

    const dto = await uploadCertificate(
      "biz-1",
      "user-1",
      { buffer: PNG, originalFileName: "../evil.html" },
      metadata,
    );

    expect(dto.id).toBe("cert-1");
    // FU-01: the stored type is the sniffed one, passed to storage for FU-02 ext
    expect(storageMock.saveAttachmentFile).toHaveBeenCalledWith(
      "biz-1",
      "certificates",
      "../evil.html",
      PNG,
      "image/png",
    );
    const created = dbMock.certificate.create.mock.calls[0]?.[0] as {
      data: { mimeType: string; originalFileName: string; pdfPath: string };
    };
    expect(created.data.mimeType).toBe("image/png");
    // FU-05: stored filename is sanitised (path components stripped)
    expect(created.data.originalFileName).toBe("evil.html");
    expect(created.data.pdfPath).toBe("biz-1/certificates/abc123.png");
  });
});

describe("attachFileToCertificate — content-sniffed type validation (FU-01)", () => {
  it("rejects an HTML buffer before entering the transaction", async () => {
    const err = await attachFileToCertificate("biz-1", "cert-1", {
      buffer: HTML,
      originalFileName: "evil.html",
    }).catch((e: unknown) => e);

    expect(err).toMatchObject({ name: "ApiError", status: 400 });
    expect(dbMock.$transaction).not.toHaveBeenCalled();
    expect(storageMock.saveAttachmentFile).not.toHaveBeenCalled();
    expect(storageMock.deleteAttachmentFile).not.toHaveBeenCalled();
  });

  it("accepts a PDF buffer and persists the sniffed MIME + sanitised name", async () => {
    dbMock.certificate.findFirst.mockResolvedValue(existingCert as never);
    storageMock.deleteAttachmentFile.mockResolvedValue(undefined as never);
    storageMock.saveAttachmentFile.mockResolvedValue("biz-1/certificates/new1.pdf" as never);
    dbMock.certificate.update.mockResolvedValue({
      ...existingCert,
      pdfPath: "biz-1/certificates/new1.pdf",
      originalFileName: "quote.pdf",
      mimeType: "application/pdf",
    } as never);

    const dto = await attachFileToCertificate("biz-1", "cert-1", {
      buffer: PDF,
      originalFileName: "../../quote.pdf",
    });

    expect(dto.id).toBe("cert-1");
    expect(storageMock.deleteAttachmentFile).toHaveBeenCalledWith("biz-1/certificates/old.pdf");
    expect(storageMock.saveAttachmentFile).toHaveBeenCalledWith(
      "biz-1",
      "certificates",
      "../../quote.pdf",
      PDF,
      "application/pdf",
    );
    const updated = dbMock.certificate.update.mock.calls[0]?.[0] as {
      data: { mimeType: string; originalFileName: string; pdfPath: string };
    };
    expect(updated.data.mimeType).toBe("application/pdf");
    expect(updated.data.originalFileName).toBe("quote.pdf");
    expect(updated.data.pdfPath).toBe("biz-1/certificates/new1.pdf");
  });
});
