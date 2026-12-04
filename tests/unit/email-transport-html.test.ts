import { beforeEach, describe, expect, it, vi } from "vitest";
import { COPYRIGHT_NOTICE } from "@/lib/copyright";

const envMock = vi.hoisted(() => ({
  env: {
    emailProvider: "smtp",
    emailHost: "smtp.example.com",
    emailPort: 587,
    emailUser: "user@example.com",
    emailPass: "secret",
    emailFrom: "sender@example.com",
    resendApiKey: "",
    smtpInsecureTls: false,
  },
  isEmailConfigured: () => true,
}));

const sendMailMock = vi.hoisted(() =>
  vi.fn(async (_msg: Record<string, unknown>) => ({ messageId: "smtp-1" })),
);

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: sendMailMock,
      verify: vi.fn(),
    })),
  },
}));
vi.mock("@/lib/env", () => envMock);

import { buildTransport } from "@/server/email-transport";

const ATTACHMENT = {
  filename: "payment-qr.png",
  content: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  contentType: "image/png",
  cid: "payment-qr",
};

beforeEach(() => {
  sendMailMock.mockClear();
  envMock.env.emailProvider = "smtp";
  envMock.env.emailUser = "user@example.com";
  envMock.env.emailPass = "secret";
  envMock.env.emailFrom = "sender@example.com";
  envMock.env.resendApiKey = "";
});

describe("SMTP transport — HTML and inline images", () => {
  it("uses supplied HTML and appends the footer to both parts", async () => {
    const transport = buildTransport("smtp");
    expect(transport).not.toBeNull();

    await transport!.send({
      to: "client@example.com",
      subject: "Invoice",
      text: "Plain body",
      html: "<h1>Custom</h1>",
      attachments: [ATTACHMENT],
    });

    const mail = sendMailMock.mock.calls[0][0] as {
      text: string;
      html: string;
      attachments: Array<Record<string, unknown>>;
    };

    expect(mail.html).toContain("<h1>Custom</h1>");
    expect(mail.html).toContain(COPYRIGHT_NOTICE);
    expect(mail.text).toContain(COPYRIGHT_NOTICE);
    // Custom HTML must not be replaced by the text rendition.
    expect(mail.html).not.toContain("Plain body");

    expect(mail.attachments[0]).toMatchObject({
      filename: "payment-qr.png",
      contentType: "image/png",
      cid: "payment-qr",
      contentDisposition: "inline",
    });
  });

  it("derives clickable HTML from text when no HTML part is supplied", async () => {
    const transport = buildTransport("smtp");

    await transport!.send({
      to: "client@example.com",
      subject: "Invoice",
      text: "Pay at https://app.test/s/tok",
    });

    const mail = sendMailMock.mock.calls[0][0] as { html: string };
    expect(mail.html).toContain('<a href="https://app.test/s/tok">');
  });

  it("marks non-CID attachments as regular files", async () => {
    const transport = buildTransport("smtp");
    await transport!.send({
      to: "client@example.com",
      subject: "Invoice",
      text: "body",
      attachments: [{ filename: "invoice.pdf", content: Buffer.from("%PDF") }],
    });

    const mail = sendMailMock.mock.calls[0][0] as {
      attachments: Array<Record<string, unknown>>;
    };
    expect(mail.attachments[0].contentDisposition).toBe("attachment");
    expect(mail.attachments[0].cid).toBeUndefined();
  });
});

describe("Resend transport — HTML and inline images", () => {
  it("maps CID attachments to content_id and keeps the custom HTML", async () => {
    envMock.env.emailProvider = "resend";
    envMock.env.resendApiKey = "re_123";
    envMock.env.emailFrom = "sender@example.com";

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ id: "re-1" }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const transport = buildTransport("resend");
    await transport!.send({
      to: "client@example.com",
      subject: "Invoice",
      text: "Plain body",
      html: "<h1>Custom</h1>",
      attachments: [ATTACHMENT],
    });

    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1].body,
    ) as {
      html: string;
      attachments: Array<Record<string, unknown>>;
    };

    expect(body.html).toContain("<h1>Custom</h1>");
    expect(body.html).toContain(COPYRIGHT_NOTICE);
    expect(body.attachments[0]).toMatchObject({
      filename: "payment-qr.png",
      content_type: "image/png",
      content_id: "payment-qr",
    });
    expect(body.attachments[0].content).toBe(ATTACHMENT.content.toString("base64"));

    vi.unstubAllGlobals();
  });
});
