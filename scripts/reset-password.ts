/**
 * Manual password reset — bypasses email flow entirely.
 *
 * Usage:
 *   npx tsx scripts/reset-password.ts <email> <new-password>
 *
 * Example:
 *   npx tsx scripts/reset-password.ts owner@example.com "MyNewP@ssw0rd!2026"
 *
 * Requirements:
 *   - DATABASE_URL and BETTER_AUTH_SECRET env vars (or .env loaded)
 *   - New password must be ≥12 characters and meet complexity rules
 *     (at least 3 of: uppercase, lowercase, digits, special chars)
 */

import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";
import { hashPassword } from "better-auth/crypto";

const db = createPrismaClient();

async function main() {
  const [, , email, newPassword] = process.argv;

  if (!email || !newPassword) {
    console.error("Usage: npx tsx scripts/reset-password.ts <email> <new-password>");
    process.exit(1);
  }

  if (newPassword.length < 12) {
    console.error("Password must be at least 12 characters.");
    process.exit(1);
  }

  // Validate complexity: at least 3 of 4 character classes
  let classes = 0;
  if (/[A-Z]/.test(newPassword)) classes++;
  if (/[a-z]/.test(newPassword)) classes++;
  if (/[0-9]/.test(newPassword)) classes++;
  if (/[^A-Za-z0-9]/.test(newPassword)) classes++;
  if (classes < 3) {
    console.error("Password must contain at least 3 of: uppercase, lowercase, digits, special characters.");
    process.exit(1);
  }

  const user = await db.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true, email: true, name: true },
  });

  if (!user) {
    console.error(`No user found with email: ${email}`);
    process.exit(1);
  }

  const account = await db.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
    select: { id: true },
  });

  if (!account) {
    console.error(`No credential account found for user: ${user.email} (may use OAuth)`);
    process.exit(1);
  }

  const hashedPassword = await hashPassword(newPassword);

  await db.account.update({
    where: { id: account.id },
    data: { password: hashedPassword },
  });

  // Revoke all existing sessions for security
  const revoked = await db.session.deleteMany({ where: { userId: user.id } });

  console.log(`✓ Password reset for ${user.email} (${user.id})`);
  console.log(`✓ Revoked ${revoked.count} existing session(s)`);
  console.log(`\nYou can now sign in at https://quotetotax.com/auth/signin`);
}

main()
  .catch((e) => {
    console.error("Error:", e.message);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
