// READ-ONLY pre-cleanup inspection (companion to cleanup-test-users.ts).
// Lists candidate test users + related auth rows and proves they carry no
// business/quote/invoice data. Never mutates anything.
import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

const db = createPrismaClient();

const CANDIDATES = [
  "contacttonywest@pm.me",
  "contacttonywest@outlook.com",
  "pmtonywest@outlook.com",
  "quotetotax.cider632@passfwd.com",
  "verifytest@example.test",
  "quotetotax.bogged757@passfwd.com",
];

// NEVER delete the real account.
const PROTECTED = ["jackdaniels4me@proton.me"];

async function main() {
  const users = await db.user.findMany({
    where: { email: { in: CANDIDATES } },
    orderBy: { email: "asc" },
  });

  console.log(`\n=== Candidates found: ${users.length} of ${CANDIDATES.length} ===\n`);

  for (const email of CANDIDATES) {
    const user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (!user) {
      console.log(`- ${email}: NOT A USER (no row)\n`);
      continue;
    }
    if (PROTECTED.includes(user.email.toLowerCase())) {
      console.log(`- ${user.email}: PROTECTED — SKIPPED\n`);
      continue;
    }

    const [
      accounts,
      sessions,
      verifications,
      businesses,
      ownedQuotations,
      ownedInvoices,
      memberships,
      notifications,
      teamMemberships,
      twoFactor,
      invitationsSent,
      calendarAssigned,
      auditEvents,
    ] = await Promise.all([
      db.account.count({ where: { userId: user.id } }),
      db.session.count({ where: { userId: user.id } }),
      db.verification.count({ where: { identifier: user.email } }),
      db.business.count({ where: { ownerId: user.id } }),
      db.quotation.count({ where: { createdById: user.id } }),
      db.invoice.count({ where: { createdById: user.id } }),
      db.member.count({ where: { userId: user.id } }),
      db.notification.count({ where: { userId: user.id } }),
      db.teamMember.count({ where: { userId: user.id } }),
      db.twoFactor.count({ where: { userId: user.id } }),
      db.invitation.count({ where: { inviterId: user.id } }),
      db.calendarEvent.count({ where: { assignedToId: user.id } }),
      db.auditEvent.count({ where: { userId: user.id } }),
    ]);

    const hasData =
      businesses + ownedQuotations + ownedInvoices + memberships + teamMemberships + calendarAssigned > 0;

    console.log(`- ${user.email}`);
    console.log(`    userId=${user.id}  emailVerified=${user.emailVerified}  createdAt=${user.createdAt.toISOString()}`);
    console.log(
      `    account=${accounts} session=${sessions} verification=${verifications} notification=${notifications} 2fa=${twoFactor} audit=${auditEvents}`,
    );
    console.log(
      `    business=${businesses} quotation(created)=${ownedQuotations} invoice(created)=${ownedInvoices} member=${memberships} teamMember=${teamMemberships} inviteSent=${invitationsSent} calendarAssigned=${calendarAssigned}`,
    );
    console.log(`    HAS BUSINESS DATA: ${hasData ? "YES — DO NOT DELETE" : "no"}\n`);
  }

  // Belt-and-braces: protected account must exist and is untouched.
  const protectedUser = await db.user.findUnique({ where: { email: "jackdaniels4me@proton.me" } });
  console.log(
    `Protected real account jackdaniels4me@proton.me: ${protectedUser ? `present (${protectedUser.id})` : "NOT FOUND"}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
