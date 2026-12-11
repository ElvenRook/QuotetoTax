import "server-only";

/**
 * Centralised, validated access to environment variables.
 * Server-only concerns never reach client components (they use NEXT_PUBLIC_*,
 * of which there are deliberately none here).
 */
import path from "node:path";

const required: Array<[string, string]> = [["BETTER_AUTH_SECRET", "AUTH"]];

const text = (name: string) => process.env[name]?.trim() ?? "";

const fallbackAppUrl = "http://localhost:3000";

export function parseUserIdAllowlist(raw: string): string[] {
  return [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))];
}

/**
 * Validate an APP_URL value — http(s) only, else the dev fallback. Exported for tests.
 * In production, non-HTTPS throws… except on loopback hosts, where plain HTTP is
 * legitimate: the e2e suite builds and serves the production bundle on
 * `http://localhost:3100` (ci.yml Build step + playwright.config.ts webServer).
 * Public hosts and unset/invalid values still throw.
 */
export function parseAppUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new Error("APP_URL must use HTTP or HTTPS.");
    }
    const isLoopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    if (process.env.NODE_ENV === "production" && u.protocol !== "https:" && !isLoopback) {
      throw new Error("APP_URL must be a valid HTTPS URL in production.");
    }
    return raw;
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("APP_URL must be a valid HTTPS URL in production.", { cause: error });
    }
    return fallbackAppUrl;
  }
}

/** Validate a port number — integer 1..65535, else the fallback. Exported for tests. */
export function parsePort(raw: string, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 65535 ? n : fallback;
}

/**
 * Validate a session timeout/lifetime in seconds — positive integer only,
 * else the fallback. Used for SESSION_IDLE_TIMEOUT and SESSION_MAX_AGE.
 * Exported for tests.
 */
export function parseSessionSeconds(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Validate a positive integer limit, else the fallback. Used by AI budgets. */
export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/**
 * Dev-only MFA bypass (`DEV_MFA_BYPASS=1`).
 *
 * Local development convenience only: it removes the twoFactor plugin and the
 * session guards so a dev sign-in does not require an authenticator. The
 * `NODE_ENV === "development"` check is load-bearing — a stray flag in a
 * production build, the E2E server (`next dev`, but the flag is blanked in
 * playwright.config.ts), or the test runner does nothing. Exported as a
 * function (not an `env` snapshot) so every guard resolves the same rule at
 * call time and tests can exercise the production clamp with `vi.stubEnv`.
 */
export function devMfaBypassEnabled(): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  const raw = text("DEV_MFA_BYPASS").toLowerCase();
  return raw === "1" || raw === "true";
}

export const env = {
  authSecret: text("BETTER_AUTH_SECRET"),
  appUrl: parseAppUrl(text("APP_URL") || fallbackAppUrl),
  storageDir: text("STORAGE_DIR") || path.join(process.cwd(), "data", "attachments"),
  appBrandingAdminUserIds: parseUserIdAllowlist(text("APP_BRANDING_ADMIN_USER_IDS")),

  // AI — optional (single-provider legacy or multi-provider AI_PROVIDERS)
  aiApiKey: text("OPENAI_API_KEY"),
  aiBaseUrl: text("OPENAI_BASE_URL") || "https://api.openai.com/v1",
  // Default to the free local Ollama tag. A placeholder OPENAI_API_KEY is
  // still required by the OpenAI-compatible client; local Ollama ignores it.
  aiModel: text("AI_MODEL") || "phi4-mini",
  aiProviders: text("AI_PROVIDERS"), // JSON array for multi-provider fallback
  // Ollama Cloud — OpenAI-compatible (https://ollama.com/v1). Server-side key
  // only (never NEXT_PUBLIC_*); joined to the provider chain in
  // src/server/ai/providers.ts and sufficient on its own.
  ollamaApiKey: text("OLLAMA_API_KEY"),
  // Anthropic - native /v1/messages API (not OpenAI-compatible). Joined to
  // the provider chain in src/server/ai/providers.ts; sufficient on its own.
  anthropicApiKey: text("ANTHROPIC_API_KEY"),
  anthropicBaseUrl: text("ANTHROPIC_BASE_URL") || "https://api.anthropic.com",
  anthropicModel: text("ANTHROPIC_MODEL") || "claude-3-5-haiku-latest",
  // §15 AI-02: daily provider-backed AI budgets (UTC day). Offline generations
  // are deterministic and free — they are never counted. The per-user cap is
  // additional to the per-business cap and applies across a user's businesses.
  aiDailyLimit: parsePositiveInt(process.env.AI_DAILY_LIMIT, 200),
  aiUserDailyLimit: parsePositiveInt(process.env.AI_USER_DAILY_LIMIT, 50),

  // Email — SMTP (any provider) or Resend HTTP API, optional
  emailProvider: text("EMAIL_PROVIDER") || "smtp", // "smtp" | "resend" | "e2e" (e2e = test stub, never sends)
  emailHost: text("EMAIL_HOST") || "smtp.gmail.com",
  emailPort: parsePort(process.env.EMAIL_PORT || "587", 587),
  emailUser: text("EMAIL_USER"),
  emailPass: text("EMAIL_PASS"),
  emailFrom: text("EMAIL_FROM") || text("EMAIL_USER"),
  // Opt-out of SMTP certificate validation (audit S-05) — only for dev/self-
  // hosted relays with broken certs. Default = validate certificates.
  smtpInsecureTls: text("SMTP_INSECURE_TLS") === "true",
  resendApiKey: text("RESEND_API_KEY"),

  // Customer support — email-only to begin; shown on public share pages and
  // the client portal. Placeholder until a real support address exists.
  supportEmail: text("SUPPORT_EMAIL") || "support@example.com",

  webhookSecret: text("WEBHOOK_SECRET"),
  resendWebhookSecret: text("RESEND_WEBHOOK_SECRET"),
  cronSecret: text("CRON_SECRET"),

  // Turnstile bot protection (optional). Set TURNSTILE_SECRET_KEY (server) and
  // NEXT_PUBLIC_TURNSTILE_SITE_KEY (client) to enforce; unset = current
  // behaviour (no challenge). Test keys for local dev are in .env.example.
  turnstileSecretKey: text("TURNSTILE_SECRET_KEY"),

  // Google OAuth (optional). Both required to enable "Sign in with Google".
  googleClientId: text("GOOGLE_CLIENT_ID"),
  googleClientSecret: text("GOOGLE_CLIENT_SECRET"),

  // Error tracking — Sentry-compatible (GlitchTip), optional
  sentryDsn: text("SENTRY_DSN"),

  // Session security — idle timeout in seconds (default 2 hours)
  sessionIdleTimeout: parseSessionSeconds(process.env.SESSION_IDLE_TIMEOUT, 7200),

  // Session security — absolute session lifetime in seconds (default 12 hours).
  // A session can never outlive this, regardless of activity (no sliding
  // refresh — better-auth runs with session.disableSessionRefresh).
  sessionMaxAge: parseSessionSeconds(process.env.SESSION_MAX_AGE, 43200),

  // Dev-only escape hatch for local sign-in (see devMfaBypassEnabled). Always
  // false outside `next dev`; keep DEV_MFA_BYPASS out of every other env file.
  devMfaBypass: devMfaBypassEnabled(),

  // Bank background auto-match (Phase B) — global gate. Dark by default:
  // both this env flag AND the per-business settings toggle must be on for
  // a business to auto-match. Ops can hard-disable everywhere by unsetting.
  bankAutoMatchEnabled: text("BANK_AUTO_MATCH_ENABLED") === "true",

  // Stripe Connect — platform-level keys (required for payments)
  stripeSecretKey: text("STRIPE_SECRET_KEY"),
  stripeWebhookSecret: text("STRIPE_WEBHOOK_SECRET"),

  // Xero OAuth (optional) — for importing from Xero
  xeroClientId: text("XERO_CLIENT_ID"),
  xeroClientSecret: text("XERO_CLIENT_SECRET"),
  xeroRedirectUri: text("XERO_REDIRECT_URI"),

  // QuickBooks OAuth (optional) — for importing from QuickBooks Online
  quickbooksClientId: text("QUICKBOOKS_CLIENT_ID"),
  quickbooksClientSecret: text("QUICKBOOKS_CLIENT_SECRET"),
  quickbooksRedirectUri: text("QUICKBOOKS_REDIRECT_URI"),
  quickbooksEnvironment: text("QUICKBOOKS_ENVIRONMENT") || "sandbox", // "production" | "sandbox"

  // FreeAgent OAuth (optional) — for importing from FreeAgent
  freeagentClientId: text("FREEAGENT_CLIENT_ID"),
  freeagentClientSecret: text("FREEAGENT_CLIENT_SECRET"),
  freeagentRedirectUri: text("FREEAGENT_REDIRECT_URI"),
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
    // Enforce minimum entropy on auth secret — weak secrets weaken all password hashes.
    const secret = text("BETTER_AUTH_SECRET");
    if (secret && secret.length < 32) {
      throw new Error(
        `BETTER_AUTH_SECRET is too short (${secret.length} chars, minimum 32). ` +
          `Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`,
      );
    }
  }
}

export function isAiConfigured(): boolean {
  // Ollama Cloud — one key is enough to enable provider-backed AI.
  if (Boolean(env.ollamaApiKey)) return true;
  // Anthropic — native API, one key is enough.
  if (Boolean(env.anthropicApiKey)) return true;
  // Check legacy single-provider
  if (Boolean(env.aiApiKey) && Boolean(env.aiBaseUrl)) return true;
  // Check multi-provider AI_PROVIDERS config
  if (env.aiProviders) {
    try {
      const parsed = JSON.parse(env.aiProviders) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.some(
          (p) => p && typeof p === "object" && p.baseUrl && p.apiKey && p.model,
        );
      }
    } catch {
      // Malformed JSON — not configured
    }
  }
  return false;
}

/**
 * Managed desktop install marker (`QTT_INSTALLER=1`, written by the installer
 * into `config.env`).
 *
 * A desktop install runs the whole stack on the user's own machine: there is
 * no mail server to deliver a verification link to, and the only account is
 * the person sitting in front of it. Email verification therefore stays off
 * there (accounts are created verified), while hosted deployments keep the
 * mandatory verification flow. Resolved at call time so tests can stub it.
 */
export function isInstallerManaged(): boolean {
  const raw = text("QTT_INSTALLER").toLowerCase();
  return raw === "1" || raw === "true";
}

/**
 * Whether sign-up must prove ownership of the email address before the account
 * can be used. Always true for hosted deployments (they must configure email
 * before sign-up is offered); false for installer-managed desktop installs,
 * which have no transport and no second party to verify against.
 */
export function emailVerificationRequired(): boolean {
  return !isInstallerManaged();
}

export function isEmailConfigured(): boolean {
  if (env.emailProvider === "e2e") {
    // Test-only stub transport — always "configured", never opens a socket.
    return true;
  }
  if (env.emailProvider === "resend") {
    // Resend needs a verified-domain sender — EMAIL_FROM is mandatory there.
    return Boolean(env.resendApiKey) && Boolean(env.emailFrom);
  }
  return Boolean(env.emailUser) && Boolean(env.emailPass);
}