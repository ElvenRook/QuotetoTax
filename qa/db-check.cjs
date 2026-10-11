const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();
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
