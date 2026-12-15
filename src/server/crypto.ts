import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

// ---------------------------------------------------------------------------
// Secret encryption at rest — AES-256-GCM with a per-record IV
// ---------------------------------------------------------------------------
//
// Used for OAuth client secrets and per-business email passwords. The key is
// SHA-256(BETTER_AUTH_SECRET), so rotating the auth secret makes existing
// ciphertext unreadable (see AGENTS.md "Changing BETTER_AUTH_SECRET").

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
/** GCM authentication-tag length in bytes — pinned on both cipher and decipher. */
const AUTH_TAG_LENGTH = 16;

function deriveKey(): Buffer {
  return createHash("sha256").update(env.authSecret).digest();
}

/**
 * Encrypt a plaintext string. Returns `base64(iv):base64(authTag):base64(ciphertext)`.
 */
export function encrypt(plaintext: string): string {
  const key = deriveKey();
  const iv = randomBytes(IV_LENGTH);
  // authTagLength is explicit (semgrep gcm-no-tag-length): Node's default is
  // 16 bytes for AES-GCM, so this is byte-identical to the historical format —
  // stored rows decrypt unchanged.
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");

  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

/**
 * Decrypt an encrypted string (format: `iv:authTag:ciphertext`).
 */
export function decrypt(encrypted: string): string {
  const key = deriveKey();
  const [ivB64, authTagB64, ciphertext] = encrypted.split(":");

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, "base64", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}
