import "server-only";

import { PrismaClient } from "@prisma/client";

// Singleton Prisma client — reuses the connection across hot reloads in dev.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    transactionOptions: {
      timeout: 30_000,
      maxWait: 10_000,
    },
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;