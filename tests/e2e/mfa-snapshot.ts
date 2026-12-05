import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { OWNER_EMAIL } from "./helpers";

/**
 * Preserve the seed owner's enrolled authenticator across an E2E run.
 *
 * Mandatory MFA means the harness has to own the seed account's factor for the
 * duration of the run (global-setup clears it and enrols a deterministic one).
 * Locally the E2E server shares DATABASE_URL with the :3000 dev server, so
 * without this snapshot every `npm run test:e2e` would silently invalidate the
 * developer's phone/Google Authenticator entry.
 *
 * The snapshot is the raw `twoFactor` row plus `User.twoFactorEnabled`, taken
 * before global-setup resets anything and restored in global-teardown. The
 * secret column is better-auth's ciphertext under BETTER_AUTH_SECRET, which the
 * dev and E2E servers resolve to the same value (see playwright.config.ts), so
 * it round-trips unchanged. This touches only the seed owner — never
 * credentials, password hashes or business data.
 */

const SNAPSHOT_FILE = path.join(os.tmpdir(), "qtt-e2e-owner-mfa-snapshot.json");

interface FactorRow {
  id: string;
  secret: string;
  backupCodes: string;
  userId: string;
  verified: boolean;
  failedVerificationCount: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

interface OwnerMfaSnapshot {
  userId: string;
  twoFactorEnabled: boolean;
  factor: FactorRow | null;
}

function databaseUrl(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("E2E MFA snapshot: DATABASE_URL is required");
  // Neon's pooler leaks session search_path across clients (see playwright.config.ts).
  return raw.replace("-pooler.", ".");
}

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Capture the owner's current factor. Call BEFORE global-setup resets it. */
export async function snapshotOwnerMfa(): Promise<void> {
  const snapshot = await withClient(async (client) => {
    const user = await client.query<{ id: string; twoFactorEnabled: boolean }>(
      'SELECT id, "twoFactorEnabled" FROM "User" WHERE email = $1',
      [OWNER_EMAIL],
    );
    const owner = user.rows[0];
    if (!owner) {
      throw new Error(`E2E MFA snapshot: seed owner ${OWNER_EMAIL} not found (run the seed first)`);
    }
    const factor = await client.query<FactorRow>(
      `SELECT id, secret, "backupCodes", "userId", verified,
              "failedVerificationCount", "lockedUntil", "createdAt", "updatedAt"
         FROM "twoFactor" WHERE "userId" = $1`,
      [owner.id],
    );
    return {
      userId: owner.id,
      twoFactorEnabled: owner.twoFactorEnabled,
      factor: factor.rows[0] ?? null,
    };
  });

  fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(snapshot), "utf8");
}

/**
 * Put the owner's pre-run factor back. Returns false when there is no snapshot
 * (e.g. global-setup aborted before taking one). Safe to call more than once:
 * the snapshot file is removed on success.
 */
export async function restoreOwnerMfa(): Promise<boolean> {
  if (!fs.existsSync(SNAPSHOT_FILE)) return false;
  const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8")) as OwnerMfaSnapshot;

  await withClient(async (client) => {
    await client.query("BEGIN");
    try {
      await client.query('DELETE FROM "twoFactor" WHERE "userId" = $1', [snapshot.userId]);
      if (snapshot.factor) {
        const f = snapshot.factor;
        await client.query(
          `INSERT INTO "twoFactor"
             (id, secret, "backupCodes", "userId", verified,
              "failedVerificationCount", "lockedUntil", "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            f.id,
            f.secret,
            f.backupCodes,
            f.userId,
            f.verified,
            f.failedVerificationCount,
            f.lockedUntil,
            f.createdAt,
            f.updatedAt,
          ],
        );
      }
      await client.query('UPDATE "User" SET "twoFactorEnabled" = $2 WHERE id = $1', [
        snapshot.userId,
        snapshot.twoFactorEnabled,
      ]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
  });

  fs.rmSync(SNAPSHOT_FILE, { force: true });
  return true;
}

export function ownerMfaSnapshotFile(): string {
  return SNAPSHOT_FILE;
}
