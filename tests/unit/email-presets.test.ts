/**
 * Mail-provider presets + port allowlist (Settings → Email).
 *
 * The presets are the product contract for "Gmail / Outlook / Custom": the
 * well-known hosts must not silently drift, and the port allowlist is the
 * port-scan guard for user-supplied mail servers.
 */
import { describe, expect, it } from "vitest";

import {
  ALLOWED_MAIL_PORTS,
  EMAIL_PROVIDER_OPTIONS,
  EMAIL_PROVIDER_PRESETS,
  isAllowedMailPort,
  isEmailProviderKind,
  presetFor,
  presetServerDefaults,
} from "@/lib/email-presets";

describe("email provider presets", () => {
  it("pins the Gmail hosts and implicit-TLS ports", () => {
    expect(EMAIL_PROVIDER_PRESETS.GMAIL.smtp).toEqual({ host: "smtp.gmail.com", port: 465, secure: true });
    expect(EMAIL_PROVIDER_PRESETS.GMAIL.imap).toEqual({ host: "imap.gmail.com", port: 993, secure: true });
    expect(EMAIL_PROVIDER_PRESETS.GMAIL.appPasswordUrl).toContain("apppasswords");
  });

  it("pins the Outlook hosts (STARTTLS SMTP, implicit-TLS IMAP)", () => {
    expect(EMAIL_PROVIDER_PRESETS.OUTLOOK.smtp).toEqual({
      host: "smtp-mail.outlook.com",
      port: 587,
      secure: false,
    });
    expect(EMAIL_PROVIDER_PRESETS.OUTLOOK.imap).toEqual({
      host: "outlook.office365.com",
      port: 993,
      secure: true,
    });
  });

  it("keeps Gmail/Outlook server fields read-only and Custom editable", () => {
    expect(presetFor("GMAIL").editable).toBe(false);
    expect(presetFor("OUTLOOK").editable).toBe(false);
    expect(presetFor("CUSTOM").editable).toBe(true);
  });

  it("warns that Microsoft may require SMTP AUTH to be enabled", () => {
    expect(presetFor("OUTLOOK").notice).toMatch(/SMTP AUTH/i);
  });

  it("offers exactly Gmail, Outlook and Custom, in that order", () => {
    expect(EMAIL_PROVIDER_OPTIONS.map((option) => option.kind)).toEqual(["GMAIL", "OUTLOOK", "CUSTOM"]);
  });

  it("narrows unknown values", () => {
    expect(isEmailProviderKind("GMAIL")).toBe(true);
    expect(isEmailProviderKind("YAHOO")).toBe(false);
    expect(isEmailProviderKind(null)).toBe(false);
  });

  it("derives form defaults from the preset", () => {
    expect(presetServerDefaults("GMAIL")).toEqual({
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapSecure: true,
    });
  });
});

describe("mail port allowlist", () => {
  it("allows the standard SMTP and IMAP ports", () => {
    expect(ALLOWED_MAIL_PORTS).toEqual([25, 143, 465, 587, 993, 2525]);
    for (const port of ALLOWED_MAIL_PORTS) expect(isAllowedMailPort(port)).toBe(true);
  });

  it("rejects ports that would turn the feature into a port scanner", () => {
    for (const port of [0, 22, 80, 443, 3306, 3389, 5432, 6379, 8080, 65535]) {
      expect(isAllowedMailPort(port)).toBe(false);
    }
  });
});
