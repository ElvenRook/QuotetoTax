import "dotenv/config";
import { hostname, userInfo } from "node:os";
import { createPrismaClient } from "@/server/prisma-client";

/**
 * Operator-run MFA reset (support recovery).
 *
 * MFA is mandatory and there is deliberately no self-service disable: the only
 * ways a user regains access after losing both their authenticator app and
 * their printed backup codes are (a) signing in with a passkey, or (b) this
 * script, run by an operator after verifying the person's identity out of band.
 *
 * What it does, in one transaction:
 *   1. Deletes the TOTP secret + backup codes (`TwoFactor` rows).
 *   2. Sets `User.twoFactorEnabled = false` — the next sign-in lands on
 *      /auth/setup-2fa and must enrol a fresh authenticator.
 *   3. Revokes every session for the user (a pending session must not outlive
 *      the credential it was waiting on).
 *   4. Optionally deletes the user's passkeys (`--remove-passkeys`) — only when
 *      the user has also lost those, otherwise leave them: they are still a
 *      valid second factor.
 *   5. Writes an `auth.mfa_reset` audit row (operator, reason, what was removed).
 *
 * It never touches the password, OAuth accounts, membership, or business data,
 * and it cannot run against a user that does not exist (no create/upsert).
 *
 * Usage (points at DATABASE_URL — back up first):
 *   npm run auth:reset-mfa -- --email user@example.com --confirm user@example.com \
 *     [--reason "phone replaced, identity verified by phone"] \
 *     [--remove-passkeys] [--dry-run]
 */

const args = process.argv.slice(2);
const flag = (name: string): string | null => {
  const withValue = args.find((a) => a.startsWith(`--${name}=`));
  if (withValue) return withValue.slice(name.length + 3);
  const idx = args.indexOf(`--${name}`);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1].startsWith("--")) return args[idx + 1];
  return null;
};

const email = flag("email")?.trim().toLowerCase() ?? null;
const confirm = flag("confirm")?.trim().toLowerCase() ?? null;
const reason = flag("reason")?.trim() ?? "";
const removePasskeys = args.includes("--remove-passkeys");
const dryRun = args.includes("--dry-run");

function fail(message: string): never {
  console.error(`reset-mfa: ${message}`);
  process.exit(1);
}

if (!email) fail("--email is required");
if (!dryRun && confirm !== email) {
  fail(
    `refusing to run without confirmation. Re-run with --confirm ${email}\n` +
      "(verify the user's identity out of band first — this is the last-resort recovery path)",
  );
}
const targetEmail: string = email;

const db = createPrismaClient();

async function main() {
  const user = await db.user.findFirst({
    where: { email: targetEmail },
    select: { id: true, email: true, twoFactorEnabled: true },
  });
  if (!user) fail(`no user with email ${targetEmail}`);

  const [twoFactor, passkeys, sessions] = await Promise.all([
    db.twoFactor.count({ where: { userId: user.id } }),
    db.passkey.count({ where: { userId: user.id } }),
    db.session.count({ where: { userId: user.id } }),
  ]);

  const plan = {
    user: user.email,
    twoFactorEnabledBefore: user.twoFactorEnabled,
    remove: {
      totpSecretsAndBackupCodes: twoFactor,
      passkeys: removePasskeys ? passkeys : 0,
      sessionsRevoked: sessions,
    },
    keepPasskeys: !removePasskeys ? passkeys : 0,
    reason: reason || null,
    dryRun,
  };

  if (dryRun) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }

  await db.$transaction(async (tx) => {
    await tx.twoFactor.deleteMany({ where: { userId: user.id } });
    if (removePasskeys) await tx.passkey.deleteMany({ where: { userId: user.id } });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false } });
    await tx.auditEvent.create({
      data: {
        action: "auth.mfa_reset",
        userId: user.id,
        metadataJson: JSON.stringify({
          operator: `${userInfo().username}@${hostname()}`,
          reason: reason || null,
          removedTotp: twoFactor,
          removedPasskeys: removePasskeys ? passkeys : 0,
          sessionsRevoked: sessions,
        }),
      },
    });
  });

  console.log(JSON.stringify({ ...plan, done: true }, null, 2));
  console.log("\nThe user must sign in again and will be asked to enrol a new authenticator.");
}

main()
  .catch((e) => {
    console.error("reset-mfa failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => {
    void db.$disconnect();
  });
