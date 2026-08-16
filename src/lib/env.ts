/**
 * Centralised, validated access to environment variables.
 * Server-only concerns never reach client components (they use NEXT_PUBLIC_*,
 * of which there are deliberately none here).
 */
const required: Array<[string, string]> = [["BETTER_AUTH_SECRET", "AUTH"]];
const optional = ["DATABASE_URL", "APP_URL"];

const text = (name: string) => process.env[name]?.trim() ?? "";

export const env = {
  databaseUrl: text("DATABASE_URL") || "file:./dev.db",
  authSecret: text("BETTER_AUTH_SECRET"),
  appUrl: text("APP_URL") || "http://localhost:3000",

  // AI — optional
  aiApiKey: text("OPENAI_API_KEY"),
  aiBaseUrl: text("OPENAI_BASE_URL") || "https://api.openai.com/v1",
  aiModel: text("AI_MODEL") || "gpt-4o-mini",

  // Email — Gmail SMTP, optional
  emailHost: text("EMAIL_HOST") || "smtp.gmail.com",
  emailPort: Number(process.env.EMAIL_PORT || "587"),
  emailUser: text("EMAIL_USER"),
  emailPass: text("EMAIL_PASS"),
  emailFrom: text("EMAIL_FROM") || text("EMAIL_USER"),

  webhookSecret: text("WEBHOOK_SECRET"),

  // Error tracking — Sentry-compatible (GlitchTip), optional
  sentryDsn: text("SENTRY_DSN"),
} as const;

export function hasMissingSecrets(): string[] {
  const missing = required.filter(([name]) => !text(name)).map(([name, label]) => `${name} (${label})`);
  return missing;
}

export function assertEnvOk(checkMissing = true) {
  if (checkMissing) {
    const missing = hasMissingSecrets();
    if (missing.length > 0) {
      throw new Error(
        `Missing environment variables: ${missing.join(", ")}. ` +
          `Copy .env.example to .env and fill in the values.`,
      );
    }
  }
  void optional;
}

export function isAiConfigured(): boolean {
  return Boolean(env.aiApiKey) && Boolean(env.aiBaseUrl);
}

export function isEmailConfigured(): boolean {
  return Boolean(env.emailUser) && Boolean(env.emailPass);
}