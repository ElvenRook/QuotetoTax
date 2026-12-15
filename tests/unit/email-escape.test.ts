import { describe, expect, it, vi, beforeEach } from "vitest";

const envMock = vi.hoisted(() => ({
  env: {
    emailProvider: "smtp",
    emailHost: "smtp.gmail.com",
    emailPort: 587,
    emailUser: "user@example.com",
    emailPass: "secret",
    emailFrom: "user@example.com",
    resendApiKey: "",
    appUrl: "https://quotetotax.test",
    authSecret: "test-secret",
  },
  isEmailConfigured: () => true,
  isInstallerManaged: () => false,
}));

type SendArgs = { to: string; subject: string; text: string };
const sendMock = vi.hoisted(() =>
  vi.fn(async (_msg: SendArgs): Promise<{ providerMessageId: string }> => ({ providerMessageId: "msg-1" })),
);

const dbMock = vi.hoisted(() => ({
  business: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  emailRecord: {
    create: vi.fn(),
    update: vi.fn(),
  },
  // No stored per-business account: sends use the stubbed instance transport.
  businessEmailConfig: {
    findUnique: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("@/lib/env", () => envMock);
vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/server/quotations", () => ({ getQuoteForOwner: vi.fn() }));
vi.mock("@/server/invoices", () => ({ getInvoiceForOwner: vi.fn() }));
vi.mock("@/server/business-id", () => ({ requireBusinessId: vi.fn() }));
vi.mock("@/server/pdf", () => ({ renderQuotePdf: vi.fn(), renderInvoicePdf: vi.fn() }));
vi.mock("@/server/email-transport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/email-transport")>();
  return {
    ...actual,
    getTransport: () => ({ name: "smtp", send: sendMock }),
    getTransportForBusiness: async () => ({
      transport: { name: "smtp", send: sendMock },
      config: null,
      source: "environment" as const,
    }),
  };
});

import {
  sendAccountExistsEmail,
  sendPasswordResetEmail,
  sendLoginNotificationEmail,
  sendClientPortalMagicLink,
  sendTeamInvitationEmail,
  sendPaymentReceipt,
  sendQuoteAcceptedNotification,
} from "@/server/email-senders";
import { textToHtml } from "@/server/email-transport";

function lastText(): string {
  const msg = sendMock.mock.calls[sendMock.mock.calls.length - 1][0] as SendArgs;
  return msg.text;
}

beforeEach(() => {
  sendMock.mockClear();
  dbMock.business.findFirst.mockReset().mockResolvedValue({ name: "Tom & Jerry Ltd", email: "owner@example.com" });
  dbMock.business.findUnique.mockReset().mockResolvedValue({ organizationId: "org-1" });
  dbMock.emailRecord.create.mockReset().mockResolvedValue({ id: "rec-1" });
  dbMock.emailRecord.update.mockReset().mockResolvedValue({
    id: "rec-1",
    status: "SENT",
    sentAt: new Date(),
    providerMessageId: "msg-1",
    businessId: "b1",
    to: "client@example.com",
    subject: "s",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
});

// Senders build plain text only; escaping happens once at the transport
// boundary (textToHtml). Pre-escaping here made the text part show entities
// ("Tom &amp; Jerry") and the HTML part double-escape ("Tom &amp;amp; Jerry").
describe("email senders keep user content raw", () => {
  it("sendAccountExistsEmail renders Tom & Jerry raw in text, escaped once in HTML", async () => {
    await sendAccountExistsEmail({ email: "busy@example.com", name: "Tom & Jerry" });

    const text = lastText();
    expect(text).toContain("Hi Tom & Jerry,");
    expect(text).not.toContain("&amp;");

    const html = textToHtml(text);
    expect(html).toContain("Tom &amp; Jerry");
    expect(html).not.toContain("&amp;amp;");
  });

  it("sendPasswordResetEmail keeps names with apostrophes and ampersands raw", async () => {
    await sendPasswordResetEmail({ email: "o@example.com", name: "O'Brien & Sons" }, "tok-1");

    const text = lastText();
    expect(text).toContain("Hi O'Brien & Sons,");
    expect(text).toContain("https://quotetotax.test/auth/reset-password?token=tok-1");
    expect(text).not.toContain("&#39;");
    expect(text).not.toContain("&amp;");
  });

  it("sendLoginNotificationEmail keeps device, IP and time raw", async () => {
    await sendLoginNotificationEmail("u@example.com", "Tom & Jerry", "Mozilla/5.0 (Windows NT 10.0)", "192.168.0.1");

    const text = lastText();
    expect(text).toContain("Hi Tom & Jerry,");
    expect(text).toContain("Device: Windows PC");
    expect(text).toContain("IP address: 192.168.0.1");
    expect(text).not.toContain("&amp;");
  });

  it("sendClientPortalMagicLink keeps business names and the URL raw", async () => {
    const sent = await sendClientPortalMagicLink(
      "c@example.com",
      "Casey",
      "Smith & Sons",
      "https://quotetotax.test/portal/verify?token=abc",
    );

    expect(sent).toBe(true);
    const text = lastText();
    expect(text).toContain("the Smith & Sons client portal.");
    expect(text).toContain("https://quotetotax.test/portal/verify?token=abc");
    expect(text).not.toContain("&amp;");
  });

  it("sendTeamInvitationEmail keeps the org name raw", async () => {
    await sendTeamInvitationEmail("m@example.com", "ACME & Co", "admin", "https://quotetotax.test/invite?t=1", new Date("2026-10-01T00:00:00Z"));

    const text = lastText();
    expect(text).toContain("join ACME & Co on QuotetoTax");
    expect(text).toContain("https://quotetotax.test/invite?t=1");
    expect(text).not.toContain("&amp;");
  });

  it("sendQuoteAcceptedNotification keeps the acceptor name raw", async () => {
    await sendQuoteAcceptedNotification("b1", "QT-00001", "Tom & Jerry");

    const text = lastText();
    expect(text).toContain("accepted by Tom & Jerry.");
    expect(text).toContain("Hi Tom & Jerry Ltd,");
    expect(text).not.toContain("&amp;");
  });

  it("sendPaymentReceipt keeps client, business and payment reference raw", async () => {
    await sendPaymentReceipt(
      "b1",
      {
        invoiceNumber: "INV-00042",
        grandTotalPence: 12500n,
        client: { email: "client@example.com", name: "Tom & Jerry", companyName: null },
      },
      { amountPence: 12500, paymentRef: "A&B-1", method: "Bank transfer" },
    );

    const text = lastText();
    expect(text).toContain("Dear Tom & Jerry,");
    expect(text).toContain("Payment reference: A&B-1");
    expect(text).toContain("Kind regards,");
    expect(text).toContain("Tom & Jerry Ltd");
    expect(text).not.toContain("&amp;");
    expect(text).not.toContain("&#39;");
  });
});
