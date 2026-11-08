import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

/**
 * Backfill Team.memberCount for all teams.
 *
 *   npx tsx scripts/backfill-team-member-count.ts              # apply
 *   npx tsx scripts/backfill-team-member-count.ts --dry-run    # preview only
 *
 * Idempotent — recounts from actual TeamMember rows every time.
 * Runs against whatever DATABASE_URL points at — back up first.
 */
const db = createPrismaClient();

const DRY_RUN = process.argv.includes("--dry-run");

async function main() {
  const teams = await db.team.findMany({
    select: { id: true, name: true, memberCount: true },
    orderBy: { name: "asc" },
  });

  console.log(
    `Found ${teams.length} team(s).${DRY_RUN ? " (dry run — no writes)" : ""}`,
  );

  let updated = 0;
  let unchanged = 0;

  for (const team of teams) {
    const actualCount = await db.teamMember.count({ where: { teamId: team.id } });

    if (actualCount === team.memberCount) {
      unchanged++;
      continue;
    }

    console.log(
      `  ${team.name}: memberCount ${team.memberCount} → ${actualCount}`,
    );

    if (!DRY_RUN) {
      await db.team.update({
        where: { id: team.id },
        data: { memberCount: actualCount },
      });
    }
    updated++;
  }

  console.log(
    `Done. Updated ${updated}, unchanged ${unchanged}.${DRY_RUN ? " (dry run — no writes)" : ""}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
