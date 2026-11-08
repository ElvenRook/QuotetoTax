import "server-only";

import { PrismaClient } from "@prisma/client";
import { createPrismaPg } from "./prisma-client";

// Singleton Prisma client — reuses the connection across hot reloads in dev.
// Prisma 7: the driver adapter is mandatory (engines removed), so it is
// constructed via createPrismaPg (honours ?schema= for test suites) to keep
// log/transactionOptions fully typed.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: createPrismaPg(process.env.DATABASE_URL),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    transactionOptions: {
      timeout: 30_000,
      maxWait: 10_000,
    },
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;