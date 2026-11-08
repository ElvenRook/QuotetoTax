import "dotenv/config";
import { createPrismaClient } from "@/server/prisma-client";

const db = createPrismaClient();

async function main() {
  const users = await db.user.findMany({ take: 3, select: { id: true, email: true, name: true } });
  console.log("Users:", JSON.stringify(users, null, 2));

  const members = await db.member.findMany({ take: 3, select: { id: true, userId: true, organizationId: true, role: true } });
  console.log("Members:", JSON.stringify(members, null, 2));

  const businesses = await db.business.findMany({ take: 3, select: { id: true, organizationId: true, name: true, deletedAt: true } });
  console.log("Businesses:", JSON.stringify(businesses, null, 2));

  const accounts = await db.account.findMany({ take: 3, select: { id: true, userId: true, providerId: true } });
  console.log("Accounts:", JSON.stringify(accounts, null, 2));
}

main().finally(() => db.$disconnect());
