/**
 * Business SMTP transport wiring (Settings → Email).
 *
 * Nodemailer itself is mocked: this test pins what the app hands it — the
 * resolved address (SSRF guard), SNI/certificate name, STARTTLS enforcement,
 * auth, From/Reply-To, HTML derivation, inline attachments and the copyright
 * footer. The real socket behaviour belongs to nodemailer.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  env: {
    emailProvider: "smtp",
    emailHost: "smtp.env.test",
    emailPort: 587,
    emailUser: "",
    emailPass: "",
    emailFrom: "",
    resendApiKey: "",
    authSecret: "test-secret",
  },
  isEmailConfigured: () => false,
  isInstallerManaged: () => false,
}));
vi.mock("@/server/email-config", () => ({
  getBusinessEmailConfig: vi.fn(),
  getBusinessEmailConfigSafe: vi.fn(),
  emailNotConfiguredMessage: () => "not configured",
}));
vi.mock("@/server/network-guard", () => ({
  resolveMailHost: vi.fn(async (host: string) => ({
    host,
    address: "203.0.113.10",
    family: 4,
  })),
}));

const { sendMail, verify, close, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn(async (_message?: unknown) => ({ messageId: "<test@quotetotax>" }));
  const verify = vi.fn(async () => true);
  const close = vi.fn();
  const createTransport = vi.fn((_options?: unknown) => ({ sendMail, verify, close }));
  return { sendMail, verify, close, createTransport };
});

vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { businessSmtpTransport, smtpFailureMessage } from "@/server/email-transport";
import type { ResolvedBusinessEmailConfig } from "@/server/email-config";

function config(overrides: Partial<ResolvedBusinessEmailConfig> = {}): ResolvedBusinessEmailConfig {
  return {
    id: "cfg-1",
    businessId: "biz-1",
    provider: "GMAIL",
    enabled: true,
    fromName: "Smith & Sons",
    fromEmail: "accounts@smith.example",
    replyTo: null,
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: "accounts@smith.example",
    smtpPass: "app-password",
    imapEnabled: false,
    imapHost: null,
    imapPort: null,
    imapSecure: true,
    imapUser: null,
    imapPass: null,
    imapSaveSent: false,
    lastVerifiedAt: null,
    lastError: null,
    lastErrorAt: null,
    updatedAt: new Date("2026-12-11T10:00:00Z"),
    ...overrides,
  };
}

function transportOptions(): Record<string, unknown> {
  const call = createTransport.mock.calls.at(-1)?.[0] as Record<string, unknown> | undefined;
  return call ?? {};
}

beforeEach(() => {
  sendMail.mockClear();
  verify.mockClear();
  close.mockClear();
  createTransport.mockClear();
});

describe("businessSmtpTransport", () => {
  it("connects to the resolved address but keeps the provider's name for TLS", async () => {
    const transport = await businessSmtpTransport(config());
    expect(transport).not.toBeNull();

    const options = transportOptions();
    expect(options.host).toBe("203.0.113.10");
    expect(options.port).toBe(587);
    expect(options.secure).toBe(false);
    expect(options.requireTLS).toBe(true);
    expect(options.auth).toEqual({ user: "accounts@smith.example", pass: "app-password" });
    expect(options.tls).toMatchObject({ rejectUnauthorized: true, servername: "smtp.gmail.com" });
  });

  it("uses implicit TLS on port 465", async () => {
    await businessSmtpTransport(config({ smtpPort: 465, smtpSecure: true }));
    const options = transportOptions();
    expect(options.secure).toBe(true);
    expect(options.requireTLS).toBe(false);
  });

  it("returns null without a password", async () => {
    expect(await businessSmtpTransport(config({ smtpPass: "" }))).toBeNull();
    expect(createTransport).not.toHaveBeenCalled();
  });

  it("sends from the business name and address with Reply-To", async () => {
    const transport = await businessSmtpTransport(config({ replyTo: "replies@smith.example" }));
    await transport!.send({ to: "client@example.com", subject: "Quote QT-00001", text: "Hello there" });

    const message = sendMail.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(message.from).toBe("Smith & Sons <accounts@smith.example>");
    expect(message.replyTo).toBe("replies@smith.example");
    expect(message.to).toBe("client@example.com");
    expect(message.subject).toBe("Quote QT-00001");
    expect(String(message.text)).toContain("Hello there");
    expect(String(message.text)).toContain("All rights reserved");
    // No custom HTML: the transport derives an HTML rendition from the text.
    expect(String(message.html)).toContain("Hello there");
  });

  it("falls back to the bare address when no from-name is set", async () => {
    const transport = await businessSmtpTransport(config({ fromName: null }));
    await transport!.send({ to: "client@example.com", subject: "S", text: "T" });
    expect((sendMail.mock.calls.at(-1)?.[0] as { from: string }).from).toBe("accounts@smith.example");
  });

  it("keeps custom HTML and marks CID images inline", async () => {
    const transport = await businessSmtpTransport(config());
    await transport!.send({
      to: "client@example.com",
      subject: "S",
      text: "T",
      html: "<p>Custom</p>",
      attachments: [
        { filename: "logo.png", content: Buffer.from("x"), contentType: "image/png", cid: "logo" },
        { filename: "quote.pdf", content: Buffer.from("y"), contentType: "application/pdf" },
      ],
    });

    const message = sendMail.mock.calls.at(-1)?.[0] as {
      html?: string;
      attachments?: Array<{ contentDisposition: string }>;
    };
    expect(message.html).toContain("<p>Custom</p>");
    expect(message.html).toContain("All rights reserved");
    expect(message.attachments?.map((a) => a.contentDisposition)).toEqual(["inline", "attachment"]);
  });

  it("returns the provider message id", async () => {
    const transport = await businessSmtpTransport(config());
    const result = await transport!.send({ to: "client@example.com", subject: "S", text: "T" });
    expect(result.providerMessageId).toBe("<test@quotetotax>");
  });
});

describe("smtpFailureMessage", () => {
  it("explains rejected credentials", () => {
    expect(smtpFailureMessage({ code: "EAUTH", responseCode: 535 })).toMatch(/rejected the username or password/i);
    expect(smtpFailureMessage({ responseCode: 535 })).toMatch(/rejected/i);
  });

  it("explains DNS, refused and timeout failures", () => {
    expect(smtpFailureMessage({ code: "ENOTFOUND" })).toMatch(/could not be found/i);
    expect(smtpFailureMessage({ code: "ECONNREFUSED" })).toMatch(/refused/i);
    expect(smtpFailureMessage({ code: "ETIMEDOUT" })).toMatch(/timed out/i);
  });

  it("falls back to the server response and truncates it", () => {
    expect(smtpFailureMessage({ response: "550 relay denied" })).toContain("550 relay denied");
    expect(smtpFailureMessage({ message: "x".repeat(600) }).length).toBeLessThanOrEqual(300);
  });
});
