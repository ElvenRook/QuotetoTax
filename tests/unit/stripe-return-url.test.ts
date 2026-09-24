import { describe, it, expect } from "vitest";
import { portalInvoiceReturnUrls } from "@/lib/portal-urls";

describe("portalInvoiceReturnUrls (BS-04)", () => {
  it("builds success/cancel URLs from the canonical APP_URL", () => {
    const { successUrl, cancelUrl } = portalInvoiceReturnUrls(
      "https://quotetotax.com",
      "inv_123",
    );
    expect(successUrl).toBe("https://quotetotax.com/portal/invoices/inv_123?paid=1");
    expect(cancelUrl).toBe("https://quotetotax.com/portal/invoices/inv_123?cancelled=1");
  });

  it("strips trailing slashes from APP_URL", () => {
    const { successUrl } = portalInvoiceReturnUrls("https://quotetotax.com/", "inv_1");
    expect(successUrl).toBe("https://quotetotax.com/portal/invoices/inv_1?paid=1");
  });

  it("works with a dev http APP_URL", () => {
    const { cancelUrl } = portalInvoiceReturnUrls("http://localhost:3000", "inv_9");
    expect(cancelUrl).toBe("http://localhost:3000/portal/invoices/inv_9?cancelled=1");
  });
});
