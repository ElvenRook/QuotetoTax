import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { db } from "@/server/db";
import { env, assertEnvOk } from "@/lib/env";

assertEnvOk();

export const auth = betterAuth({
  appName: "Quotation Master",
  database: prismaAdapter(db, { provider: "sqlite" }),
  secret: env.authSecret,
  baseURL: env.appUrl,
  trustedOrigins: [env.appUrl],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // Email verification requires a mail provider; keep signup friction-free for
    // the on-site quotation workflow. Business owners verify identity via login.
    requireEmailVerification: false,
    autoSignIn: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh sliding once/day
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },
  advanced: {
    cookiePrefix: "qm",
    cookieSameSite: "lax",
  },
});

export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];