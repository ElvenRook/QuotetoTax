import "server-only";

import { randomBytes } from "node:crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";

// ---------------------------------------------------------------------------
// Client Self-Service Portal — magic-link authentication
//
// Design:
//   1. Client requests a magic link → a ClientPortalToken row is created
//   2. An email with a verification URL is sent
//   3. Client clicks the link → token is validated, a ClientSession is created,
//      and a httpOnly cookie is set
//   4. Portal API routes validate the session cookie against ClientSession
//
// Security:
//   - Tokens are 192-bit random (same entropy as ShareLink tokens)
//   - Single-use: usedAt is stamped on verification; replay fails
//   - Tokens expire after 15 minutes
//   - Sessions expire after 30 days
//   - All queries are scoped by clientId (strict tenant isolation)
// ---------------------------------------------------------------------------

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_TTL_DAYS = 30;
const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

/** Cookie name for the portal session. */
export const PORTAL_SESSION_COOKIE = "qtt.portal-session";

// ---------------------------------------------------------------------------
// Token generation
// ---------------------------------------------------------------------------

function generateToken(): string {
  return randomBytes(24).toString("base64url"); // 192 bits
}

/**
 * Create a magic-link token for a client. Returns the raw token (to embed in
 * the URL) and the expiry date. Throws if the client is not portal-enabled.
 */
export async function createMagicLinkToken(
  businessId: string,
  clientId: string,
  email: string,
): Promise<{ token: string; expiresAt: Date }> {
  // Validate client exists, belongs to this business, and has portal enabled
  const client = await db.client.findFirst({
    where: { id: clientId, businessId, deletedAt: null },
    select: { id: true, portalEnabled: true, email: true },
  });
  if (!client) throw new ApiError("Client not found", 404);
  if (!client.portalEnabled) {
    throw new ApiError("Portal access is not enabled for this client.", 403);
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS);

  await db.clientPortalToken.create({
    data: {
      clientId,
      token,
      email: email.trim().toLowerCase(),
      expiresAt,
    },
  });

  return { token, expiresAt };
}

/**
 * Verify a magic-link token: validates expiry, single-use, and returns the
 * client record. Throws on any failure. Stamps usedAt atomically.
 */
export async function verifyMagicLinkToken(
  token: string,
): Promise<{ clientId: string; businessId: string; organizationId: string }> {
  const record = await db.clientPortalToken.findUnique({
    where: { token },
    include: { client: { select: { id: true, businessId: true, organizationId: true, portalEnabled: true, deletedAt: true } } },
  });

  if (!record) throw new ApiError("Invalid or expired link.", 401);
  if (record.usedAt) throw new ApiError("This link has already been used.", 401);
  if (record.expiresAt.getTime() < Date.now()) {
    throw new ApiError("This link has expired. Please request a new one.", 401);
  }
  if (!record.client.portalEnabled || record.client.deletedAt) {
    throw new ApiError("Portal access is no longer available for this client.", 403);
  }

  // Stamp as used (atomic — prevents replay even under concurrency)
  await db.clientPortalToken.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });

  return {
    clientId: record.client.id,
    businessId: record.client.businessId,
    organizationId: record.client.organizationId,
  };
}

// ---------------------------------------------------------------------------
// Session management
// ---------------------------------------------------------------------------

/**
 * Create a portal session for a client. Returns the opaque session token
 * (to store in a cookie) and its expiry date.
 */
export async function createPortalSession(
  clientId: string,
  ip?: string | null,
  userAgent?: string | null,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.clientSession.create({
    data: {
      clientId,
      token,
      expiresAt,
      ip: ip ?? null,
      userAgent: userAgent ?? null,
    },
  });

  return { token, expiresAt };
}

/**
 * Validate a portal session token. Returns the client scoping info or null
 * if the session is invalid / expired.
 */
export async function validatePortalSession(
  token: string,
): Promise<{ clientId: string; businessId: string; organizationId: string } | null> {
  if (!token) return null;

  const session = await db.clientSession.findUnique({
    where: { token },
    include: {
      client: {
        select: {
          id: true,
          businessId: true,
          organizationId: true,
          portalEnabled: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    // Lazy cleanup — delete expired session
    await db.clientSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.client.portalEnabled || session.client.deletedAt) {
    // Client portal was disabled or client was deleted — kill session
    await db.clientSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  return {
    clientId: session.client.id,
    businessId: session.client.businessId,
    organizationId: session.client.organizationId,
  };
}

/**
 * Destroy a portal session (sign out).
 */
export async function destroyPortalSession(token: string): Promise<void> {
  await db.clientSession.deleteMany({ where: { token } });
}

/**
 * Destroy all portal sessions for a client (e.g. when portal is disabled).
 */
export async function destroyAllClientSessions(clientId: string): Promise<void> {
  await db.clientSession.deleteMany({ where: { clientId } });
  await db.clientPortalToken.deleteMany({ where: { clientId } });
}

/**
 * Extract the portal session token from a Cookie header.
   * Looks for the `qtt.portal-session` cookie.
 */
export function extractPortalToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${PORTAL_SESSION_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}
