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

import { buildTransport, emailRetryable, emailFailureMessage, textToHtml } from "@/server/email";
import { CircuitOpenError } from "@/lib/circuit-breaker";
import { escapeHtml, stripHtml, fillTemplate } from "@/lib/email-templates";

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

  it("builds the e2e stub transport when EMAIL_PROVIDER=e2e (no credentials needed)", async () => {
    envMock.env.emailProvider = "e2e";
    envMock.env.emailUser = "";
    envMock.env.emailPass = "";
    const t = buildTransport("e2e");
    expect(t).not.toBeNull();
    expect(t?.name).toBe("e2e-stub");
    const result = await t!.send({ to: "to@example.com", subject: "s", text: "b" });
    expect(result.providerMessageId).toMatch(/^e2e-/);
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

// ----------------------------------------------------------------------------
// Template injection tests — verify all user-supplied content is sanitized
// ----------------------------------------------------------------------------

describe("escapeHtml — XSS prevention", () => {
  it("escapes HTML tags", () => {
    expect(escapeHtml("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("escapes double quotes", () => {
    expect(escapeHtml('" onmouseover="alert(1)')).toBe("&quot; onmouseover=&quot;alert(1)");
  });

  it("escapes single quotes", () => {
    expect(escapeHtml("'; alert(1); '")).toBe("&#39;; alert(1); &#39;");
  });

  it("escapes ampersands", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });

  it("handles empty string", () => {
    expect(escapeHtml("")).toBe("");
  });

  it("handles plain text unchanged", () => {
    expect(escapeHtml("Hello World")).toBe("Hello World");
  });

  it("prevents script injection in client name", () => {
    const name = "<img src=x onerror=alert(1)>";
    expect(escapeHtml(name)).not.toContain("<img");
    expect(escapeHtml(name)).toContain("&lt;img");
  });
});

describe("stripHtml — subject line sanitization", () => {
  it("strips script tags", () => {
    expect(stripHtml("<script>alert(1)</script>")).toBe("alert(1)");
  });

  it("strips all HTML tags", () => {
    expect(stripHtml("Hello <b>World</b>")).toBe("Hello World");
  });

  it("strips HTML tags including attribute injections", () => {
    const input = 'test" onclick="alert(1)<script>bad</script>';
    expect(stripHtml(input)).toBe('test" onclick="alert(1)bad');
  });

  it("handles plain text unchanged", () => {
    expect(stripHtml("Plain subject")).toBe("Plain subject");
  });

  it("handles empty string", () => {
    expect(stripHtml("")).toBe("");
  });
});

describe("fillTemplate — injection resistance", () => {
  it("does not evaluate HTML in template variables", () => {
    const result = fillTemplate("Dear {CLIENT_NAME},", { CLIENT_NAME: "<script>alert(1)</script>" });
    expect(result).toBe("Dear <script>alert(1)</script>,");
  });

  it("leaves unknown tokens untouched", () => {
    const result = fillTemplate("Hello {UNKNOWN}", {});
    expect(result).toBe("Hello {UNKNOWN}");
  });

  it("replaces known tokens with user values", () => {
    const result = fillTemplate("Dear {CLIENT_NAME}", { CLIENT_NAME: "Alice" });
    expect(result).toBe("Dear Alice");
  });

  it("does not execute template expressions", () => {
    const result = fillTemplate("{NAME}", { NAME: "${process.env.SECRET}" });
    expect(result).toBe("${process.env.SECRET}");
  });
});

describe("textToHtml — URL auto-linking safety", () => {
  it("does not put attacker-controlled content inside href attributes", () => {
    const text = 'Visit https://example.com" onclick="alert(1)';
    const html = textToHtml(text);
    expect(html).not.toContain('href="https://example.com" onclick');
  });

  it("does not auto-link javascript: URLs", () => {
    const text = "Check javascript:alert(1)";
    const html = textToHtml(text);
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain("javascript:alert(1)");
  });

  it("escapes HTML in text before auto-linking", () => {
    const text = "<script>alert(1)</script>";
    const html = textToHtml(text);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("converts newlines to <br>", () => {
    const html = textToHtml("Line 1\nLine 2");
    expect(html).toContain("<br>");
  });

  it("single-escapes query separators in auto-linked URLs", () => {
    const html = textToHtml(
      "https://quotetotax.test/api/auth/verify-email?token=t1&callbackURL=%2Fdashboard",
    );
    expect(html).toContain(
      'href="https://quotetotax.test/api/auth/verify-email?token=t1&amp;callbackURL=%2Fdashboard"',
    );
    expect(html).toContain(
      ">https://quotetotax.test/api/auth/verify-email?token=t1&amp;callbackURL=%2Fdashboard<",
    );
    expect(html).not.toContain("&amp;amp;");
  });

  it("escapes plain ampersands once outside URLs and inside hrefs", () => {
    const html = textToHtml("Tom & Jerry visited https://quotetotax.test/pricing?plan=pro&ref=email");
    expect(html).toContain("Tom &amp; Jerry");
    expect(html).toContain('href="https://quotetotax.test/pricing?plan=pro&amp;ref=email"');
    expect(html).not.toContain("&amp;amp;");
  });
});