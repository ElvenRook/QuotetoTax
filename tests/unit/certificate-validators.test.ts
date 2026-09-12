import { describe, expect, it } from "vitest";
import {
  certificateCreateSchema,
  certificateUpdateSchema,
  certificateSignSchema,
} from "@/lib/validators";

describe("certificateCreateSchema", () => {
  it("accepts a minimal valid input", () => {
    const result = certificateCreateSchema.safeParse({
      certificateType: "CP12",
      inspectionDate: "2026-01-15",
    });
    expect(result.success).toBe(true);
  });

  it("accepts all optional fields", () => {
    const result = certificateCreateSchema.safeParse({
      clientId: "client-123",
      quotationId: "quote-456",
      certificateType: "EICR",
      customLabel: "Annual EICR",
      inspectionDate: "2026-01-15",
      validUntil: "2031-01-15",
      propertyAddressLine1: "42 Elm Street",
      propertyAddressLine2: "Flat 1",
      propertyCity: "London",
      propertyPostcode: "SW1A 1AA",
      dataJson: { key: "value" },
    });
    expect(result.success).toBe(true);
  });

  it("rejects missing certificateType", () => {
    const result = certificateCreateSchema.safeParse({
      inspectionDate: "2026-01-15",
    });
    expect(result.success).toBe(false);
  });

  it("rejects missing inspectionDate", () => {
    const result = certificateCreateSchema.safeParse({
      certificateType: "CP12",
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid inspectionDate format", () => {
    const result = certificateCreateSchema.safeParse({
      certificateType: "CP12",
      inspectionDate: "15/01/2026",
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid certificateType", () => {
    const result = certificateCreateSchema.safeParse({
      certificateType: "INVALID_TYPE",
      inspectionDate: "2026-01-15",
    });
    expect(result.success).toBe(false);
  });

  it("accepts validUntil as null (allows clearing)", () => {
    const result = certificateCreateSchema.safeParse({
      certificateType: "CP12",
      inspectionDate: "2026-01-15",
      validUntil: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid validUntil format", () => {
    const result = certificateCreateSchema.safeParse({
      certificateType: "CP12",
      inspectionDate: "2026-01-15",
      validUntil: "15/01/2027",
    });
    expect(result.success).toBe(false);
  });
});

describe("certificateUpdateSchema", () => {
  it("accepts empty update (no fields)", () => {
    const result = certificateUpdateSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it("accepts partial updates", () => {
    const result = certificateUpdateSchema.safeParse({
      customLabel: "Updated label",
    });
    expect(result.success).toBe(true);
  });

  it("accepts status update", () => {
    const result = certificateUpdateSchema.safeParse({
      status: "COMPLETED",
    });
    expect(result.success).toBe(true);
  });

  it("accepts validUntil as null (allows clearing)", () => {
    const result = certificateUpdateSchema.safeParse({
      validUntil: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid status", () => {
    const result = certificateUpdateSchema.safeParse({
      status: "INVALID",
    });
    expect(result.success).toBe(false);
  });
});

describe("certificateSignSchema", () => {
  it("accepts a valid signature", () => {
    const result = certificateSignSchema.safeParse({
      name: "John Smith",
      signatureDataUrl: "data:image/png;base64,iVBOR...",
      regNumber: "GS12345",
    });
    expect(result.success).toBe(true);
  });

  it("accepts without regNumber", () => {
    const result = certificateSignSchema.safeParse({
      name: "John Smith",
      signatureDataUrl: "data:image/png;base64,iVBOR...",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty name", () => {
    const result = certificateSignSchema.safeParse({
      name: "",
      signatureDataUrl: "data:image/png;base64,iVBOR...",
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty signatureDataUrl", () => {
    const result = certificateSignSchema.safeParse({
      name: "John Smith",
      signatureDataUrl: "",
    });
    expect(result.success).toBe(false);
  });

  it("trims whitespace from name", () => {
    const result = certificateSignSchema.safeParse({
      name: "  John Smith  ",
      signatureDataUrl: "data:image/png;base64,iVBOR...",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe("John Smith");
    }
  });
});
