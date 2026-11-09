/**
 * OAuth/integration token crypto (SECURITY.md §D-07 / semgrep
 * gcm-no-tag-length).
 *
 * Pins the AES-256-GCM contract of `encrypt`/`decrypt` in `src/server/oauth.ts`:
 *   - round-trip fidelity (stored `iv:tag:ciphertext` rows stay readable)
 *   - 16-byte IV and 16-byte auth tag (the format `AUTH_TAG_LENGTH` must keep)
 *   - authentication actually rejects truncation / tampering — the property
 *     the explicit `authTagLength` option exists to guarantee.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/integrations", () => ({ getIntegrationConfig: vi.fn() }));
vi.mock("@/lib/env", () => ({
  env: { authSecret: "test-secret-for-oauth-crypto" },
}));

import { env } from "@/lib/env";
import { decrypt, encrypt } from "@/server/oauth";

function segments(blob: string): { iv: Buffer; tag: Buffer; ct: Buffer } {
  const [iv, tag, ct] = blob.split(":").map((s) => Buffer.from(s, "base64"));
  return { iv: iv!, tag: tag!, ct: ct! };
}

describe("oauth token crypto (AES-256-GCM)", () => {
  it("round-trips plaintext through encrypt/decrypt", () => {
    const blob = encrypt("refresh-token-value");
    expect(decrypt(blob)).toBe("refresh-token-value");
  });

  it("emits the fixed iv:tag:ciphertext format with 16-byte IV and 16-byte tag", () => {
    const blob = encrypt("x");
    const parts = blob.split(":");
    expect(parts).toHaveLength(3);
    const { iv, tag } = segments(blob);
    expect(iv).toHaveLength(16);
    // Pins AUTH_TAG_LENGTH = 16: changing it silently breaks every stored row.
    expect(tag).toHaveLength(16);
  });

  it("rejects a truncated authentication tag", () => {
    const blob = encrypt("sensitive");
    const { iv, tag, ct } = segments(blob);
    const truncated = `${iv.toString("base64")}:${tag.subarray(0, 8).toString("base64")}:${ct.toString("base64")}`;
    expect(() => decrypt(truncated)).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const blob = encrypt("sensitive");
    const { iv, tag, ct } = segments(blob);
    const flipped = Buffer.from(ct);
    flipped[0] = flipped[0]! ^ 0xff;
    const tampered = `${iv.toString("base64")}:${tag.toString("base64")}:${flipped.toString("base64")}`;
    expect(() => decrypt(tampered)).toThrow();
  });

  it("rejects a wrong key (auth tag fails before any plaintext leaks)", () => {
    const blob = encrypt("sensitive");
    // The vi.mock env is a plain object (writable at runtime); the cast only
    // bypasses the readonly typing of the real env proxy.
    const mutableEnv = env as { authSecret: string };
    const original = mutableEnv.authSecret;
    try {
      mutableEnv.authSecret = "a-completely-different-secret";
      expect(() => decrypt(blob)).toThrow();
    } finally {
      mutableEnv.authSecret = original;
    }
  });
});
