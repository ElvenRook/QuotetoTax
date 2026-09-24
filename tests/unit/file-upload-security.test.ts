import { describe, it, expect } from "vitest";
import { sniffMimeType } from "@/lib/sniff";
import {
  extensionForMimeType,
  safeExtensionForFilename,
  sanitizeFilename,
  contentDisposition,
  validateCsvUpload,
} from "@/lib/files";
import { attachmentRelativePath } from "@/server/storage";

// §12 File Upload and Document Security — FU-02…FU-05 regression coverage.
// Helpers are pure; attachmentRelativePath only builds a relative path (no I/O).

const NUL = "\u0000";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("rest-of-png"),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("rest-of-jpeg")]);
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n", "ascii");
const WEBP = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0, 0, 0, 0]),
  Buffer.from("WEBP", "ascii"),
  Buffer.from("VP8 "),
]);
const WAV = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0, 0, 0, 0]),
  Buffer.from("WAVE", "ascii"),
  Buffer.from("fmt "),
]);
const HTML = Buffer.from('<html><script>alert(1)</script></html>', "ascii");

describe("sniffMimeType (FU-03)", () => {
  it("detects PNG / JPEG / PDF", () => {
    expect(sniffMimeType(PNG)).toBe("image/png");
    expect(sniffMimeType(JPEG)).toBe("image/jpeg");
    expect(sniffMimeType(PDF)).toBe("application/pdf");
  });

  it("detects a real WebP (RIFF + WEBP fourcc)", () => {
    expect(sniffMimeType(WEBP)).toBe("image/webp");
  });

  it("rejects non-WebP RIFF containers (WAV header)", () => {
    // Regression: the old check matched any RIFF, so a WAV passed as image/webp
    expect(sniffMimeType(WAV)).toBeNull();
  });

  it("rejects HTML, unknown bytes, empty and truncated buffers", () => {
    expect(sniffMimeType(HTML)).toBeNull();
    expect(sniffMimeType(Buffer.from("MZ90", "ascii"))).toBeNull();
    expect(sniffMimeType(Buffer.alloc(0))).toBeNull();
    expect(sniffMimeType(Buffer.from("RIFF", "ascii"))).toBeNull();
  });
});

describe("extensionForMimeType / safeExtensionForFilename (FU-02)", () => {
  it("maps validated MIME types to safe extensions", () => {
    expect(extensionForMimeType("image/jpeg")).toBe(".jpg");
    expect(extensionForMimeType("image/png")).toBe(".png");
    expect(extensionForMimeType("image/webp")).toBe(".webp");
    expect(extensionForMimeType("application/pdf")).toBe(".pdf");
    expect(extensionForMimeType("image/png".toUpperCase())).toBe(".png");
  });

  it("degrades unknown or missing MIME to .bin", () => {
    expect(extensionForMimeType("text/html")).toBe(".bin");
    expect(extensionForMimeType(null)).toBe(".bin");
    expect(extensionForMimeType(undefined)).toBe(".bin");
  });

  it("allow-lists filename extensions only as a fallback", () => {
    expect(safeExtensionForFilename("photo.jpg")).toBe(".jpg");
    expect(safeExtensionForFilename("photo.jpeg")).toBe(".jpeg");
    expect(safeExtensionForFilename("shell.exe")).toBe(".bin");
    expect(safeExtensionForFilename("page.html")).toBe(".bin");
    expect(safeExtensionForFilename("no-extension")).toBe(".bin");
  });
});

describe("attachmentRelativePath (FU-02)", () => {
  it("derives the extension from the validated MIME, not the client filename", () => {
    const p = attachmentRelativePath("biz-1", "quote-1", "evil.html", "image/png");
    expect(p).toMatch(/^biz-1\/quote-1\/[0-9a-f]{24}\.png$/);
    expect(p).not.toContain("evil");
  });

  it("never lets the client filename reach the on-disk name", () => {
    const p = attachmentRelativePath("biz-1", "quote-1", "..\\..\\web\\shell.exe", "application/pdf");
    expect(p).toMatch(/^biz-1\/quote-1\/[0-9a-f]{24}\.pdf$/);
  });

  it("degrades to .bin for unknown MIME types", () => {
    expect(attachmentRelativePath("biz-1", "quote-1", "x.html", "text/html")).toMatch(
      /\/[0-9a-f]{24}\.bin$/,
    );
  });

  it("falls back to an allow-listed extension when no MIME is supplied", () => {
    expect(attachmentRelativePath("biz-1", "quote-1", "photo.jpg")).toMatch(/\/[0-9a-f]{24}\.jpg$/);
    expect(attachmentRelativePath("biz-1", "quote-1", "run.exe")).toMatch(/\/[0-9a-f]{24}\.bin$/);
    expect(attachmentRelativePath("biz-1", "quote-1", "page.html")).toMatch(/\/[0-9a-f]{24}\.bin$/);
  });
});

describe("sanitizeFilename (FU-05)", () => {
  it("strips path components", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\Users\\x\\evil.exe")).toBe("evil.exe");
    expect(sanitizeFilename("a/b/c.pdf")).toBe("c.pdf");
  });

  it("neutralises control characters and quotes", () => {
    expect(sanitizeFilename("report\r\nX-Injected: 1.pdf")).toBe("report__X-Injected: 1.pdf");
    expect(sanitizeFilename('quote".pdf')).toBe("quote_.pdf");
    expect(sanitizeFilename(`null${NUL}byte.pdf`)).toBe("null_byte.pdf");
  });

  it("caps length at 200 characters", () => {
    expect(sanitizeFilename("x".repeat(500))).toHaveLength(200);
  });

  it("never returns an empty string", () => {
    expect(sanitizeFilename("")).toBe("file");
    expect(sanitizeFilename("   ")).toBe("file");
    expect(sanitizeFilename(NUL)).toBe("_");
  });
});

describe("contentDisposition (FU-05)", () => {
  it("never emits raw CR/LF/NUL (header injection)", () => {
    const d = contentDisposition("inline", "evil\r\nX-Injected: 1.pdf");
    expect(d).not.toMatch(/[\r\n\u0000]/);
    expect(d).not.toContain(NUL);
  });

  it("keeps exactly the two structural quotes even when the name contains quotes", () => {
    const d = contentDisposition("attachment", 'a"b\\c.pdf');
    expect(d.split('"')).toHaveLength(3);
  });

  it("includes the RFC 5987 filename* form and the requested kind", () => {
    const d = contentDisposition("inline", "receipt Ünicode.pdf");
    expect(d.startsWith("inline; ")).toBe(true);
    expect(d).toContain("filename*=UTF-8''");
    expect(d).toContain("receipt%20");
  });

  it("caps the reflected filename length", () => {
    const d = contentDisposition("inline", "y".repeat(5000));
    expect(d.length).toBeLessThan(500);
    expect(d).not.toContain("y".repeat(300));
  });
});

describe("validateCsvUpload (FU-04)", () => {
  const csv = "date,amount,description\n2026-01-01,1000,Test\n";

  it("accepts a .csv file with text content (case-insensitive)", () => {
    expect(validateCsvUpload("statement.csv", csv)).toBeNull();
    expect(validateCsvUpload("STATEMENT.CSV", csv)).toBeNull();
  });

  it("rejects files without a .csv extension", () => {
    expect(validateCsvUpload("statement.txt", csv)).toBe("File must be a .csv file");
    expect(validateCsvUpload("statement", csv)).toBe("File must be a .csv file");
  });

  it("rejects binary content carrying a .csv name (NUL bytes)", () => {
    expect(validateCsvUpload("statement.csv", `PK\u0003\u0004bin${NUL}ary`)).toBe(
      "File does not look like a CSV",
    );
  });
});
