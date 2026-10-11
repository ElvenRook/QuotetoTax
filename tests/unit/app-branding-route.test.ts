import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiUser: vi.fn(),
  isAppBrandingAdmin: vi.fn(),
  getAppBrandingLogo: vi.fn(),
  setAppBrandingLogo: vi.fn(),
  clearAppBrandingLogo: vi.fn(),
  writeAudit: vi.fn(),
  rateLimitHeaders: vi.fn(),
}));

vi.mock("@/server/session", () => ({ requireApiUser: mocks.requireApiUser }));
vi.mock("@/server/app-branding", () => ({
  isAppBrandingAdmin: mocks.isAppBrandingAdmin,
  getAppBrandingLogo: mocks.getAppBrandingLogo,
  setAppBrandingLogo: mocks.setAppBrandingLogo,
  clearAppBrandingLogo: mocks.clearAppBrandingLogo,
}));
vi.mock("@/server/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/server/rate-limit", () => ({ rateLimitHeaders: mocks.rateLimitHeaders }));
vi.mock("@/server/api-utils", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getClientIp: () => "127.0.0.1",
    handleApiError: async (error: { status?: number }) => NextResponse.json({ error: "request failed" }, { status: error.status ?? 500 }),
    jsonError: (message: string, status: number) => NextResponse.json({ error: message }, { status }),
    jsonOk: (data: unknown, status = 200) => NextResponse.json({ ok: true, data }, { status }),
    requireContentLength: () => null,
  };
});

import { DELETE, GET, POST } from "@/app/api/app-branding/logo/route";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);

function makeUploadRequest(bytes: BlobPart, type = "image/png") {
  const form = new FormData();
  form.append("logo", new File([bytes], "app-logo.png", { type }));
  return new NextRequest("http://localhost/api/app-branding/logo", {
    method: "POST",
    body: form,
  });
}

describe("app branding logo API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiUser.mockResolvedValue({ user: { id: "brand-admin" } });
    mocks.isAppBrandingAdmin.mockImplementation((userId: string) => userId === "brand-admin");
    mocks.rateLimitHeaders.mockReturnValue(null);
    mocks.writeAudit.mockResolvedValue(undefined);
    mocks.setAppBrandingLogo.mockResolvedValue(undefined);
    mocks.clearAppBrandingLogo.mockResolvedValue(undefined);
  });

  it("serves an uploaded logo publicly with safe image headers", async () => {
    mocks.getAppBrandingLogo.mockResolvedValue({
      data: Buffer.from(PNG_BYTES),
      mimeType: "image/png",
      sizeBytes: PNG_BYTES.byteLength,
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.requireApiUser).not.toHaveBeenCalled();
  });

  it("returns a fallback SVG when no logo is configured (no 404)", async () => {
    mocks.getAppBrandingLogo.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    const body = await response.text();
    expect(body).toContain("<svg");
  });

  it("rejects uploads from authenticated users outside the allowlist", async () => {
    mocks.requireApiUser.mockResolvedValue({ user: { id: "tenant-user" } });

    const response = await POST(makeUploadRequest(PNG_BYTES));

    expect(response.status).toBe(403);
    expect(mocks.setAppBrandingLogo).not.toHaveBeenCalled();
  });

  it("rejects a spoofed image MIME type by sniffing file bytes", async () => {
    const response = await POST(makeUploadRequest(Buffer.from("<script>not an image</script>"), "image/png"));

    expect(response.status).toBe(400);
    expect(mocks.setAppBrandingLogo).not.toHaveBeenCalled();
  });

  it("stores valid PNG bytes and audits the change", async () => {
    const response = await POST(makeUploadRequest(PNG_BYTES));

    expect(response.status).toBe(200);
    expect(mocks.setAppBrandingLogo).toHaveBeenCalledWith("brand-admin", expect.any(Buffer), "image/png", PNG_BYTES.byteLength);
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "app_branding.logo_update",
      userId: "brand-admin",
    }));
  });

  it("removes the logo only for an allowlisted user", async () => {
    const response = await DELETE(new NextRequest("http://localhost/api/app-branding/logo", { method: "DELETE" }));

    expect(response.status).toBe(200);
    expect(mocks.clearAppBrandingLogo).toHaveBeenCalledWith("brand-admin");
    expect(mocks.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "app_branding.logo_remove" }));
  });
});