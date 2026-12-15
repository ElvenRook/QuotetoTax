import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  PAYMENT_QR_CID,
  buildInvoicePaymentBlock,
  generatePaymentQrPng,
} from "@/server/email-qr";

const URL = "https://app.test/s/token_abc?x=1&y=2#pay";

function expectPng(buf: Buffer) {
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
}

describe("generatePaymentQrPng", () => {
  it("returns a real PNG buffer", async () => {
    const png = await generatePaymentQrPng(URL);
    expect(Buffer.isBuffer(png)).toBe(true);
    expectPng(png);
  });
});

describe("buildInvoicePaymentBlock", () => {
  it("embeds the QR by CID and keeps the link clickable", async () => {
    const block = await buildInvoicePaymentBlock({
      payUrl: URL,
      invoiceNumber: "INV-00001",
      amountPence: 123456,
      businessName: "ACME Builds",
    });

    expectPng(block.attachment.content);
    expect(block.attachment.filename).toBe("payment-qr.png");
    expect(block.attachment.contentType).toBe("image/png");
    expect(block.attachment.cid).toBe(PAYMENT_QR_CID);
    expect(block.htmlBlock).toContain(`src="cid:${PAYMENT_QR_CID}"`);
    expect(block.htmlBlock).toContain("INV-00001");
    expect(block.htmlBlock).toContain("£1,234.56");
    // The raw URL keeps a literal & in the text part, escaped once in HTML.
    expect(block.textBlock).toContain(URL);
    expect(block.textBlock).toContain("£1,234.56");
    expect(block.htmlBlock).toContain("x=1&amp;y=2");
    expect(block.htmlBlock).not.toContain('x=1&y=2"');
    // Separated from the previous sentence by a blank line.
    expect(block.textBlock.startsWith("\n\nPay invoice INV-00001 online:")).toBe(true);
    // The URL is also visible as plain text, not only behind the link text.
    expect(block.htmlBlock).toContain(`>${URL.replace(/&/g, "&amp;")}</p>`);
  });

  it("escapes invoice numbers and business names in the HTML", async () => {
    const block = await buildInvoicePaymentBlock({
      payUrl: URL,
      invoiceNumber: 'INV-<script>"1"&',
      amountPence: null,
      businessName: "A&B <Ltd>",
    });

    expect(block.htmlBlock).not.toContain("<script>");
    expect(block.htmlBlock).toContain("&lt;script&gt;");
    expect(block.htmlBlock).toContain("A&amp;B");
    expect(block.htmlBlock).toContain("&lt;Ltd&gt;");
    expect(block.textBlock).toContain('INV-<script>"1"&');
    expect(block.textBlock).not.toContain("Amount due when this email was sent");
  });
});
