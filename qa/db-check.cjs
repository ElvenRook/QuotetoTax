require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
// Mirror src/server/prisma-client.ts: PrismaPg ignores ?schema= at runtime,
// so honour it via schema option + pg search_path (see that file for why).
const cs = process.env.DATABASE_URL;
let schema;
try {
  schema = cs ? new URL(cs).searchParams.get("schema") : null;
} catch {
  schema = null;
}
const p = new PrismaClient({
  adapter: schema
    ? new PrismaPg(
        { connectionString: cs, options: `-c search_path="${schema}"` },
        { schema },
      )
    : new PrismaPg({ connectionString: cs }),
});
(async () => {
  const r = await p.quotation.findMany({
    where: { status: { in: ["ACCEPTED", "SENT", "DRAFT"] } },
    select: { id: true, title: true, status: true, quoteNumber: true },
    orderBy: { updatedAt: "desc" },
    take: 10,
  });
  console.log(JSON.stringify(r, null, 1));
  await p.$disconnect();
})();
