import pg from "pg";
import { hashPassword } from "../launcher/lib/password.mjs";

/**
 * Account recovery for an installed (desktop) copy.
 *
 * Run by `launcher/main.mjs reset-password`; never exposed over HTTP and never
 * part of a hosted deployment. It talks to the same PostgreSQL database the app
 * uses and rewrites the credential hash in the shape Better Auth expects, so
 * the existing sign-in flow accepts the new password.
 *
 * Inputs arrive through the environment (never argv, which is visible in the
 * process list): QTT_RESET_EMAIL, QTT_RESET_PASSWORD, QTT_RESET_MFA=1.
 */

const email = (process.env.QTT_RESET_EMAIL || "").trim();
const password = process.env.QTT_RESET_PASSWORD || "";
const resetMfa = process.env.QTT_RESET_MFA === "1";

function fail(message) {
  console.error(`reset-password: ${message}`);
  process.exitCode = 1;
}

async function main() {
  if (!email) return fail("no account email was supplied.");
  if (password.length < 12) return fail("the new password must be at least 12 characters.");
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return fail("DATABASE_URL is not set - run this through the QuotetoTax launcher.");
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const found = await client.query('SELECT id, email FROM "User" WHERE lower(email) = lower($1)', [email]);
    if (found.rowCount === 0) return fail(`no account exists for ${email}.`);
    const { id: userId, email: canonicalEmail } = found.rows[0];

    const updated = await client.query(
      'UPDATE "Account" SET password = $1, "updatedAt" = now() WHERE "userId" = $2 AND "providerId" = $3',
      [await hashPassword(password), userId, "credential"],
    );
    if (updated.rowCount === 0) {
      return fail(`${canonicalEmail} has no password sign-in (it may use Google or passkeys only).`);
    }

    // Sign out every existing session so the old credential cannot stay in use,
    // and mark the local account verified: desktop installs never verify by email.
    await client.query('DELETE FROM "Session" WHERE "userId" = $1', [userId]);
    await client.query('UPDATE "User" SET "emailVerified" = true, "updatedAt" = now() WHERE id = $1', [userId]);

    if (resetMfa) {
      await client.query('DELETE FROM "twoFactor" WHERE "userId" = $1', [userId]);
      await client.query('UPDATE "User" SET "twoFactorEnabled" = false WHERE id = $1', [userId]);
    }

    console.log(`Password updated for ${canonicalEmail}.`);
    if (resetMfa) console.log("MFA was cleared - you will enrol again at the next sign-in.");
    console.log("Start QuotetoTax and sign in with the new password.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
