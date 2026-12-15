/**
 * Mail-provider presets shared by the settings UI and the server.
 *
 * A preset pins the well-known hosts for Gmail and Outlook so the common case
 * is "business email + password". CUSTOM leaves the host/port fields editable
 * for any other provider (cPanel, Zoho, Fastmail, IONOS, a company relay).
 *
 * Keep this file free of server-only imports — the client form imports it too.
 */

export type EmailProviderKind = "GMAIL" | "OUTLOOK" | "CUSTOM";

export interface MailServerPreset {
  host: string;
  port: number;
  /** true = implicit TLS (465/993), false = STARTTLS upgrade (587/143). */
  secure: boolean;
}

export interface EmailProviderPreset {
  kind: EmailProviderKind;
  label: string;
  summary: string;
  /** Host/port/security are editable only for CUSTOM. */
  editable: boolean;
  smtp: MailServerPreset;
  imap: MailServerPreset;
  /** Provider-specific password instructions. */
  passwordHelp?: string;
  /** Link to the provider's app-password page, when one exists. */
  appPasswordUrl?: string;
  /** Important caveat shown under the preset. */
  notice?: string;
}

export const EMAIL_PROVIDER_PRESETS: Record<EmailProviderKind, EmailProviderPreset> = {
  GMAIL: {
    kind: "GMAIL",
    label: "Gmail",
    summary: "Personal Gmail and Google Workspace",
    editable: false,
    smtp: { host: "smtp.gmail.com", port: 465, secure: true },
    imap: { host: "imap.gmail.com", port: 993, secure: true },
    passwordHelp:
      "Google does not let apps use your normal password. Create a 16-character App Password: turn on 2-Step Verification, then generate one for “Mail”.",
    appPasswordUrl: "https://myaccount.google.com/apppasswords",
  },
  OUTLOOK: {
    kind: "OUTLOOK",
    label: "Outlook",
    summary: "Microsoft 365 and outlook.com",
    editable: false,
    smtp: { host: "smtp-mail.outlook.com", port: 587, secure: false },
    imap: { host: "outlook.office365.com", port: 993, secure: true },
    passwordHelp:
      "Use the password for your mailbox. If your organisation requires single sign-on, an administrator must enable SMTP AUTH for the account.",
    notice:
      "Microsoft has retired password sign-in for many Microsoft 365 tenants. If the test fails with “authentication unsuccessful”, ask your administrator to enable SMTP AUTH, or choose Custom and use the provider’s own mail host.",
  },
  CUSTOM: {
    kind: "CUSTOM",
    label: "Custom",
    summary: "Any other provider or your own mail server",
    editable: true,
    smtp: { host: "", port: 587, secure: false },
    imap: { host: "", port: 993, secure: true },
    passwordHelp:
      "Use the mailbox password or an app password from your provider. Your provider’s help pages list the SMTP and IMAP host names.",
  },
};

export const EMAIL_PROVIDER_OPTIONS: EmailProviderPreset[] = [
  EMAIL_PROVIDER_PRESETS.GMAIL,
  EMAIL_PROVIDER_PRESETS.OUTLOOK,
  EMAIL_PROVIDER_PRESETS.CUSTOM,
];

export function isEmailProviderKind(value: unknown): value is EmailProviderKind {
  return value === "GMAIL" || value === "OUTLOOK" || value === "CUSTOM";
}

export function presetFor(kind: EmailProviderKind): EmailProviderPreset {
  return EMAIL_PROVIDER_PRESETS[kind];
}

/** The host/port/security defaults a form should pre-fill for a preset. */
export function presetServerDefaults(kind: EmailProviderKind): {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
} {
  const preset = presetFor(kind);
  return {
    smtpHost: preset.smtp.host,
    smtpPort: preset.smtp.port,
    smtpSecure: preset.smtp.secure,
    imapHost: preset.imap.host,
    imapPort: preset.imap.port,
    imapSecure: preset.imap.secure,
  };
}

/** Ports an outbound mail connection may use (blocks port-scan abuse). */
export const ALLOWED_MAIL_PORTS = [25, 143, 465, 587, 993, 2525] as const;

export function isAllowedMailPort(port: number): boolean {
  return (ALLOWED_MAIL_PORTS as readonly number[]).includes(port);
}
