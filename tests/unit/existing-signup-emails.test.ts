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
}));

type SendArgs = { to: string; subject: string; text: string };
const sendMock = vi.hoisted(() =>
  vi.fn(async (_msg: SendArgs): Promise<{ providerMessageId: string }> => ({ providerMessageId: "msg-1" })),
);

vi.mock("@/lib/env", () => envMock);
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/quotations", () => ({ getQuoteForOwner: vi.fn() }));
vi.mock("@/server/invoices", () => ({ getInvoiceForOwner: vi.fn() }));
vi.mock("@/server/business-id", () => ({ requireBusinessId: vi.fn() }));
vi.mock("@/server/pdf", () => ({ renderQuotePdf: vi.fn(), renderInvoicePdf: vi.fn() }));
vi.mock("@/server/email-transport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/email-transport")>();
  return {
    ...actual,
    getTransport: () => ({ name: "smtp", send: sendMock }),
  };
});
vi.mock("better-auth/api", () => ({
  createEmailVerificationToken: vi.fn(async () => "test-token"),
}));

import {
  sendAccountExistsEmail,
  handleExistingSignUpEmails,
  sendVerificationEmail,
} from "@/server/email-senders";
import { createEmailVerificationToken } from "better-auth/api";

beforeEach(() => {
  sendMock.mockClear();
  vi.mocked(createEmailVerificationToken).mockClear();
});

describe("sendAccountExistsEmail", () => {
  it("sends sign-in and reset links without revealing existence over HTTP", async () => {
    await sendAccountExistsEmail({ email: "busy@example.com", name: "Busy" });

    expect(sendMock).toHaveBeenCalledTimes(1);
    const msg = sendMock.mock.calls[0][0] as { to: string; subject: string; text: string };
    expect(msg.to).toBe("busy@example.com");
    expect(msg.subject).toMatch(/already have a QuotetoTax account/i);
    expect(msg.text).toContain("https://quotetotax.test/auth/signin");
    expect(msg.text).toContain("https://quotetotax.test/auth/forgot-password");
    expect(msg.text).toContain("Hi Busy");
  });
});

describe("handleExistingSignUpEmails", () => {
  it("resends a verification link for an unverified existing account", async () => {
    await handleExistingSignUpEmails({
      id: "user-1",
      email: "pending@example.com",
      name: "Pending",
      emailVerified: false,
    });

    expect(createEmailVerificationToken).toHaveBeenCalledWith(
      "test-secret",
      "pending@example.com",
      undefined,
      3600,
    );
    expect(sendMock).toHaveBeenCalledTimes(1);
    const msg = sendMock.mock.calls[0][0] as { to: string; subject: string; text: string };
    expect(msg.subject).toMatch(/verify your QuotetoTax email/i);
    expect(msg.text).toContain("test-token");
    expect(msg.text).toContain("https://quotetotax.test/api/auth/verify-email");
    expect(msg.text).toContain("&callbackURL=%2Fdashboard");
    expect(msg.text).not.toContain("&amp;callbackURL");
  });

  it("sends the account-exists notice for a verified existing account", async () => {
    await handleExistingSignUpEmails({
      id: "user-2",
      email: "done@example.com",
      name: "Done",
      emailVerified: true,
    });

    expect(createEmailVerificationToken).not.toHaveBeenCalled();
    expect(sendMock).toHaveBeenCalledTimes(1);
    const msg = sendMock.mock.calls[0][0] as { subject: string };
    expect(msg.subject).toMatch(/already have a QuotetoTax account/i);
  });
});

describe("sendVerificationEmail — unconfigured transport", () => {
  it("throws 503 when getTransport is null", async () => {
    const transport = await import("@/server/email-transport");
    vi.spyOn(transport, "getTransport").mockReturnValue(null);
    await expect(
      sendVerificationEmail({ email: "x@example.com" }, "https://example.com/v", "t"),
    ).rejects.toMatchObject({ status: 503 });
  });
});
