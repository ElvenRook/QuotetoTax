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
  },
  isEmailConfigured: () => true,
}));

vi.mock("@/lib/env", () => envMock);
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/quotations", () => ({ getQuoteForOwner: vi.fn() }));
vi.mock("@/server/invoices", () => ({ getInvoiceForOwner: vi.fn() }));
vi.mock("@/server/business-id", () => ({ requireBusinessId: vi.fn() }));
vi.mock("@/server/pdf", () => ({ renderQuotePdf: vi.fn(), renderInvoicePdf: vi.fn() }));

import { buildTransport, emailRetryable, emailFailureMessage } from "@/server/email";
import { CircuitOpenError } from "@/lib/circuit-breaker";

beforeEach(() => {
  envMock.env.emailProvider = "smtp";
  envMock.env.emailUser = "user@example.com";
  envMock.env.emailPass = "secret";
  envMock.env.emailFrom = "user@example.com";
  envMock.env.resendApiKey = "";
});

describe("buildTransport — provider selection", () => {
  it("builds an SMTP transport when EMAIL_USER/PASS are set", () => {
    const t = buildTransport("smtp");
    expect(t).not.toBeNull();
    expect(t?.name).toBe("smtp");
  });

  it("returns null for SMTP without credentials", () => {
    envMock.env.emailUser = "";
    envMock.env.emailPass = "";
    expect(buildTransport("smtp")).toBeNull();
  });

  it("builds a Resend transport when RESEND_API_KEY + EMAIL_FROM are set", () => {
    envMock.env.emailProvider = "resend";
    envMock.env.emailUser = "";
    envMock.env.emailPass = "";
    envMock.env.resendApiKey = "re_123";
    envMock.env.emailFrom = "quotes@example.com";
    const t = buildTransport("resend");
    expect(t).not.toBeNull();
    expect(t?.name).toBe("resend");
  });

  it("returns null for Resend without an API key", () => {
    envMock.env.emailProvider = "resend";
    expect(buildTransport("resend")).toBeNull();
  });

  it("returns null for Resend without a verified-domain sender", () => {
    envMock.env.emailProvider = "resend";
    envMock.env.resendApiKey = "re_123";
    envMock.env.emailFrom = "";
    expect(buildTransport("resend")).toBeNull();
  });
});

describe("emailRetryable — transient vs permanent", () => {
  it("retries socket errors (SMTP)", () => {
    const err = new Error("socket hang up");
    (err as { code?: string }).code = "ECONNRESET";
    expect(emailRetryable(err)).toBe(true);
  });

  it("retries fetch network failures via cause.code", () => {
    const err = new TypeError("fetch failed");
    (err as { cause?: { code?: string } }).cause = { code: "ECONNREFUSED" };
    expect(emailRetryable(err)).toBe(true);
  });

  it("retries SMTP 4xx replies but not 5xx", () => {
    const four = new Error("421 busy");
    (four as { responseCode?: number }).responseCode = 421;
    expect(emailRetryable(four)).toBe(true);

    const five = new Error("550 rejected");
    (five as { responseCode?: number }).responseCode = 550;
    expect(emailRetryable(five)).toBe(false);
  });

  it("retries Resend 429 and 5xx but not other 4xx", () => {
    const tooMany = new Error("rate limited");
    (tooMany as { status?: number }).status = 429;
    expect(emailRetryable(tooMany)).toBe(true);

    const server = new Error("boom");
    (server as { status?: number }).status = 500;
    expect(emailRetryable(server)).toBe(true);

    const auth = new Error("unauthorized");
    (auth as { status?: number }).status = 401;
    expect(emailRetryable(auth)).toBe(false);

    const invalid = new Error("invalid from");
    (invalid as { status?: number }).status = 422;
    expect(emailRetryable(invalid)).toBe(false);
  });

  it("never counts a CircuitOpenError as retryable", () => {
    expect(emailRetryable(new CircuitOpenError(5_000))).toBe(false);
  });
});

describe("emailFailureMessage — user-facing failure text", () => {
  it("tells the user to wait during a breaker outage", () => {
    const msg = emailFailureMessage(new CircuitOpenError(5_000));
    expect(msg).toContain("temporarily unavailable");
  });

  it("points at credentials for 4xx provider rejections", () => {
    const err = new Error("unauthorized");
    (err as { status?: number }).status = 401;
    expect(emailFailureMessage(err)).toContain("credentials");
  });

  it("gives a generic message otherwise", () => {
    expect(emailFailureMessage(new Error("connection refused"))).toContain("credentials");
  });
});