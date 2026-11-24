import { describe, it, expect } from "vitest";
import { MAX_RECEIPT_BYTES, validateReceiptFile } from "@/lib/image-compress";

function makeFile(name: string, type: string, size = 8): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe("validateReceiptFile", () => {
  it("accepts JPG, PNG, WebP and PDF", () => {
    const allowed = [
      ["receipt.jpg", "image/jpeg"],
      ["receipt.png", "image/png"],
      ["receipt.webp", "image/webp"],
      ["receipt.pdf", "application/pdf"],
    ] as const;
    for (const [name, type] of allowed) {
      expect(validateReceiptFile(makeFile(name, type))).toBeNull();
    }
  });

  it("tells iPhone users how to convert HEIC/HEIF photos", () => {
    expect(validateReceiptFile(makeFile("IMG_1234.HEIC", "image/heic"))).toContain(
      "export or save the photo as JPG",
    );
    expect(validateReceiptFile(makeFile("IMG_1234.heif", "image/heif"))).toContain(
      "HEIC photos aren't supported",
    );
  });

  it("rejects other formats and files over 10 MB", () => {
    expect(validateReceiptFile(makeFile("receipt.gif", "image/gif"))).toBe(
      "Only JPG, PNG, WebP and PDF files are accepted.",
    );
    expect(
      validateReceiptFile(makeFile("big.png", "image/png", MAX_RECEIPT_BYTES + 1)),
    ).toContain("Maximum is 10 MB");
  });
});
