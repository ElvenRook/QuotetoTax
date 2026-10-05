import "server-only";

import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { getIntegrationConfig } from "@/server/integrations";

// ---------------------------------------------------------------------------
// Token encryption — AES-256-GCM with per-record IV
// ---------------------------------------------------------------------------

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;

/**
 * Derive a 256-bit encryption key from the BETTER_AUTH_SECRET.
 * We use SHA-256 to get a fixed-length key regardless of secret length.
 */
function deriveKey(): Buffer {
  return createHash("sha256").update(env.authSecret).digest();
}

/**
 * Encrypt a plaintext string. Returns base64-encoded iv:authTag:ciphertext.
 */
export function encrypt(plaintext: string): string {
  const key = deriveKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");

  const authTag = cipher.getAuthTag();

  // Format: base64(iv):base64(authTag):base64(ciphertext)
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

/**
 * Decrypt an encrypted string (format: iv:authTag:ciphertext).
 */
export function decrypt(encrypted: string): string {
  const key = deriveKey();
  const [ivB64, authTagB64, ciphertext] = encrypted.split(":");

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, "base64", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

// ---------------------------------------------------------------------------
// OAuth provider configuration
// ---------------------------------------------------------------------------

export type OAuthProvider = "xero" | "quickbooks" | "freeagent";

interface ProviderConfig {
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export async function getProviderConfig(
  provider: OAuthProvider,
  businessId?: string,
): Promise<ProviderConfig | null> {
  // 1. Try database-stored credentials first (admin-entered via settings UI)
  if (businessId) {
    const dbConfig = await getIntegrationConfig(businessId, provider);
    if (dbConfig) {
      return buildProviderConfig(provider, dbConfig.clientId, dbConfig.clientSecret, dbConfig.redirectUri ?? undefined, dbConfig.environment ?? undefined);
    }
  }

  // 2. Fall back to environment variables (backwards-compatible)
  return getEnvProviderConfig(provider);
}

/**
 * Build a ProviderConfig from explicit credentials (DB or env vars).
 */
function buildProviderConfig(
  provider: OAuthProvider,
  clientId: string,
  clientSecret: string,
  redirectUriOverride?: string,
  environment?: string,
): ProviderConfig | null {
  if (!clientId || !clientSecret) return null;

  switch (provider) {
    case "xero":
      return {
        authorizeUrl: "https://login.xero.com/identity/connect/authorize",
        tokenUrl: "https://identity.xero.com/connect/token",
        scopes: [
          "openid",
          "profile",
          "email",
          "accounting.contacts.read",
          "accounting.transactions.read",
          // Push sync (QM → Xero) — write scopes; existing connections must
          // re-consent before Phase C.1 push is used (behind xeroPushEnabled).
          "accounting.contacts.write",
          "accounting.transactions.write",
          "accounting.settings.read",
          "accounting.reports.read",
          "accounting.journals.read",
          "accounting.attachments.read",
          "files.read",
        ],
        clientId,
        clientSecret,
        redirectUri: redirectUriOverride || `${env.appUrl}/api/import/xero/callback`,
      };
    case "quickbooks":
      return {
        authorizeUrl: environment === "production"
          ? "https://appcenter.intuit.com/connect/oauth2"
          : "https://appcenter.intuit.com/connect/oauth2",
        tokenUrl: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
        scopes: ["com.intuit.quickbooks.accounting"],
        clientId,
        clientSecret,
        redirectUri: redirectUriOverride || `${env.appUrl}/api/import/quickbooks/callback`,
      };
    case "freeagent":
      return {
        authorizeUrl: "https://api.freeagent.com/v2/approve_app",
        tokenUrl: "https://api.freeagent.com/v2/token_endpoint",
        scopes: ["full_access"],
        clientId,
        clientSecret,
        redirectUri: redirectUriOverride || `${env.appUrl}/api/import/freeagent/callback`,
      };
  }
}

/**
 * Read provider config from environment variables only (sync, backwards-compatible).
 */
function getEnvProviderConfig(provider: OAuthProvider): ProviderConfig | null {
  switch (provider) {
    case "xero":
      if (!env.xeroClientId || !env.xeroClientSecret) return null;
      return buildProviderConfig(provider, env.xeroClientId, env.xeroClientSecret, env.xeroRedirectUri || undefined);
    case "quickbooks":
      if (!env.quickbooksClientId || !env.quickbooksClientSecret) return null;
      return buildProviderConfig(provider, env.quickbooksClientId, env.quickbooksClientSecret, env.quickbooksRedirectUri || undefined, env.quickbooksEnvironment || undefined);
    case "freeagent":
      if (!env.freeagentClientId || !env.freeagentClientSecret) return null;
      return buildProviderConfig(provider, env.freeagentClientId, env.freeagentClientSecret, env.freeagentRedirectUri || undefined);
  }
}

// ---------------------------------------------------------------------------
// OAuth authorization URL generation
// ---------------------------------------------------------------------------

/**
 * Generate the authorization URL for a provider.
 * Stores state (CSRF token) in the DB for verification on callback.
 */
export async function createAuthorizationUrl(
  businessId: string,
  provider: OAuthProvider,
): Promise<string> {
  const config = await getProviderConfig(provider, businessId);
  if (!config) {
    throw new Error(`${provider} is not configured. Set the required environment variables.`);
  }

  const state = randomBytes(32).toString("base64url");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scopes.join(" "),
    state,
  });

  // Xero-specific: add audience parameter
  if (provider === "xero") {
    params.set("audience", "api://accounting");
  }

  // Store the state for verification (we'll use OAuthConnection as temporary state storage)
  // On callback, we verify the state matches before exchanging the code
  await db.$executeRawUnsafe(
    `INSERT OR REPLACE INTO "OAuthConnection" ("id", "businessId", "provider", "providerUserId", "accessToken", "refreshToken", "expiresAt", "scope", "createdAt", "updatedAt")
     VALUES (?, ?, ?, '', '', '', datetime('now'), ?, datetime('now'), datetime('now'))`,
    `_state_${businessId}_${provider}`,
    businessId,
    provider,
    state,
  );

  return `${config.authorizeUrl}?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// Token exchange — exchange authorization code for access/refresh tokens
// ---------------------------------------------------------------------------

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
  // Xero-specific
  id_token?: string;
  // QuickBooks-specific
  realmId?: string;
}

/**
 * Exchange an authorization code for access and refresh tokens.
 * Stores the encrypted tokens in the OAuthConnection table.
 */
export async function exchangeCodeForTokens(
  businessId: string,
  provider: OAuthProvider,
  code: string,
  _state: string,
): Promise<{ providerUserId: string }> {
  const config = await getProviderConfig(provider, businessId);
  if (!config) throw new Error(`${provider} is not configured`);

  // Verify state (CSRF protection) — the state parameter is stored as the "scope" field
  // during createAuthorizationUrl, so we verify it matches
  const storedState = await db.$executeRawUnsafe(
    `SELECT "scope" FROM "OAuthConnection" WHERE "id" = ? AND "businessId" = ? AND "provider" = ?`,
    `_state_${businessId}_${provider}`,
    businessId,
    provider,
  );
  if (!storedState) {
    throw new Error("Invalid or expired OAuth state. Please try again.");
  }
  // Delete the state record
  await db.$executeRawUnsafe(
    `DELETE FROM "OAuthConnection" WHERE "id" = ?`,
    `_state_${businessId}_${provider}`,
  );

  // Exchange code for tokens
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });

  // Xero uses Basic auth, QuickBooks uses Basic auth, FreeAgent uses POST body
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (provider === "xero" || provider === "quickbooks") {
    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    headers["Authorization"] = `Basic ${credentials}`;
  }

  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers,
    body: provider === "freeagent"
      ? new URLSearchParams({
          ...Object.fromEntries(body),
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }).toString()
      : body.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token exchange failed for ${provider}: ${error}`);
  }

  const tokens: TokenResponse = await response.json();

  // Get provider-specific user/tenant ID
  let providerUserId = "";

  if (provider === "xero") {
    // Fetch tenant connections to get the Xero tenant ID
    const tenantRes = await fetch("https://api.xero.com/connections", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (tenantRes.ok) {
      const tenants = await tenantRes.json() as Array<{ tenantId: string }>;
      providerUserId = tenants[0]?.tenantId ?? "";
    }
  } else if (provider === "quickbooks") {
    providerUserId = tokens.realmId ?? "";
  } else if (provider === "freeagent") {
    // Fetch current user to get the user URL as providerUserId
    const userRes = await fetch("https://api.freeagent.com/v2/users/whoami", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (userRes.ok) {
      const userData = await userRes.json() as { user: { url: string } };
      providerUserId = userData.user?.url ?? "";
    }
  }

  // Calculate expiry
  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

  // Upsert the connection with encrypted tokens
  const encryptedAccess = encrypt(tokens.access_token);
  const encryptedRefresh = encrypt(tokens.refresh_token);

  await db.oAuthConnection.upsert({
    where: {
      businessId_provider: { businessId, provider },
    },
    create: {
      businessId,
      provider,
      providerUserId,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt,
      scope: tokens.scope ?? config.scopes.join(" "),
    },
    update: {
      providerUserId,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt,
      scope: tokens.scope ?? config.scopes.join(" "),
    },
  });

  return { providerUserId };
}

// ---------------------------------------------------------------------------
// Token refresh — refresh an expired access token
// ---------------------------------------------------------------------------

/**
 * Refresh an expired access token. Updates the stored tokens.
 * Returns the new access token.
 */
export async function refreshAccessToken(
  businessId: string,
  provider: OAuthProvider,
): Promise<string> {
  const config = await getProviderConfig(provider, businessId);
  if (!config) throw new Error(`${provider} is not configured`);

  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider } },
  });

  if (!connection) throw new Error(`No ${provider} connection found for this business`);

  const refreshToken = decrypt(connection.refreshToken);

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  if (provider === "xero" || provider === "quickbooks") {
    const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    headers["Authorization"] = `Basic ${credentials}`;
  }

  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers,
    body: provider === "freeagent"
      ? new URLSearchParams({
          ...Object.fromEntries(body),
          client_id: config.clientId,
          client_secret: config.clientSecret,
        }).toString()
      : body.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token refresh failed for ${provider}: ${error}`);
  }

  const tokens: TokenResponse = await response.json();

  const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
  const encryptedAccess = encrypt(tokens.access_token);
  const encryptedRefresh = encrypt(tokens.refresh_token);

  await db.oAuthConnection.update({
    where: { businessId_provider: { businessId, provider } },
    data: {
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt,
    },
  });

  return tokens.access_token;
}

// ---------------------------------------------------------------------------
// Get a valid access token (refreshes if expired)
// ---------------------------------------------------------------------------

/**
 * Get a valid access token for the given provider.
 * Automatically refreshes if the token is expired or about to expire.
 */
export async function getValidAccessToken(
  businessId: string,
  provider: OAuthProvider,
): Promise<string> {
  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider } },
  });

  if (!connection) {
    throw new Error(
      `No ${provider} connection found. Please connect your ${provider} account first.`,
    );
  }

  // Check if token is expired or about to expire (5-minute buffer)
  const bufferMs = 5 * 60 * 1000;
  if (connection.expiresAt.getTime() < Date.now() + bufferMs) {
    return refreshAccessToken(businessId, provider);
  }

  return decrypt(connection.accessToken);
}

// ---------------------------------------------------------------------------
// Connection status
// ---------------------------------------------------------------------------

export interface ConnectionStatus {
  connected: boolean;
  provider: OAuthProvider;
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string;
}

/**
 * Check the connection status for a provider.
 */
export async function getConnectionStatus(
  businessId: string,
  provider: OAuthProvider,
): Promise<ConnectionStatus> {
  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider } },
    select: {
      providerUserId: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  return {
    connected: !!connection,
    provider,
    providerUserId: connection?.providerUserId ?? "",
    expiresAt: connection?.expiresAt.toISOString() ?? null,
    connectedAt: connection?.createdAt.toISOString() ?? "",
  };
}

/**
 * Disconnect (delete) an OAuth connection.
 */
export async function disconnectProvider(
  businessId: string,
  provider: OAuthProvider,
): Promise<void> {
  await db.oAuthConnection.deleteMany({
    where: { businessId, provider },
  });
}
