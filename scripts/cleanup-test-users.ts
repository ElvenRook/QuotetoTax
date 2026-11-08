// Targeted test-account cleanup (2026-09-23 test-account purge).
// Deletes ONLY the user-confirmed no-data test accounts: user + account +
// session + verification rows. Never touches protected accounts, never
// deletes business/quote/invoice data (safety re-check aborts if any exists).
import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

const db = createPrismaClient();

// User-confirmed final list (2026-09-23): the 5 candidates with zero
// business/quote/invoice data. KEPT: contacttonywest@pm.me (has business),
// jackdaniels4me@proton.me (real account).
const DELETE_THESE = [
  "contacttonywest@outlook.com",
  "pmtonywest@outlook.com",
  "quotetotax.cider632@passfwd.com",
  "verifytest@example.test",
  "quotetotax.bogged757@passfwd.com",
];

const NEVER_DELETE = [
  "jackdaniels4me@proton.me",
  "contacttonywest@pm.me",
  "owner@example.com",
];

async function main() {
  const users = await db.user.findMany({ where: { email: { in: DELETE_THESE } } });

  if (users.length !== DELETE_THESE.length) {
    const found = users.map((u) => u.email);
    const missing = DELETE_THESE.filter((e) => !found.includes(e));
    console.error(`ABORT: expected ${DELETE_THESE.length} users, found ${users.length}. Missing: ${missing.join(", ")}`);
    process.exitCode = 1;
    return;
  }

  for (const u of users) {
    if (NEVER_DELETE.includes(u.email.toLowerCase())) {
      console.error(`ABORT: ${u.email} is on the never-delete list.`);
      process.exitCode = 1;
      return;
    }
  }

  const deleted: string[] = [];

  for (const user of users) {
    const result = await db.$transaction(async (tx) => {
      // Safety re-check inside the transaction: refuse if any business data appeared.
      const [businesses, quotations, invoices, memberships] = await Promise.all([
        tx.business.count({ where: { ownerId: user.id } }),
        tx.quotation.count({ where: { createdById: user.id } }),
        tx.invoice.count({ where: { createdById: user.id } }),
        tx.member.count({ where: { userId: user.id } }),
      ]);
      if (businesses + quotations + invoices + memberships > 0) {
        throw new Error(
          `SAFETY ABORT for ${user.email}: business=${businesses} quotation=${quotations} invoice=${invoices} member=${memberships}`,
        );
      }

      // Order: children first (session/account/verification), then user.
      // AuditEvent.userId is SetNull on delete? (kept anyway — count was 0).
      const sessions = await tx.session.deleteMany({ where: { userId: user.id } });
      const accounts = await tx.account.deleteMany({ where: { userId: user.id } });
      const verifications = await tx.verification.deleteMany({ where: { identifier: user.email } });
      const notifications = await tx.notification.deleteMany({ where: { userId: user.id } });
      const twoFactor = await tx.twoFactor.deleteMany({ where: { userId: user.id } });
      const teamMembers = await tx.teamMember.deleteMany({ where: { userId: user.id } });
      const userRow = await tx.user.delete({ where: { id: user.id } });

      return {
        session: sessions.count,
        account: accounts.count,
        verification: verifications.count,
        notification: notifications.count,
        twoFactor: twoFactor.count,
        teamMember: teamMembers.count,
        user: userRow.email,
      };
    });

    deleted.push(result.user);
    console.log(
      `DELETED ${result.user}: user=1 account=${result.account} session=${result.session} verification=${result.verification} notification=${result.notification} 2fa=${result.twoFactor} teamMember=${result.teamMember}`,
    );
  }

  console.log(`\nDone. ${deleted.length} users deleted.`);
  console.log("Kept: contacttonywest@pm.me (business data), jackdaniels4me@proton.me (real).");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
