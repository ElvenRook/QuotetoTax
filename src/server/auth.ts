import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";
import { db } from "@/server/db";
import { env, assertEnvOk } from "@/lib/env";
import { sendPasswordResetEmail } from "@/server/email";

assertEnvOk();

const isHttps = env.appUrl.startsWith("https://");

export const auth = betterAuth({
  appName: "Quotation Master",
  database: prismaAdapter(db, { provider: "sqlite" }),
  secret: env.authSecret,
  baseURL: env.appUrl,
  trustedOrigins: [env.appUrl],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    // Email verification requires a mail provider; business owners verify
    // identity via login. Password reset works once EMAIL_* is configured.
    requireEmailVerification: false,
    autoSignIn: true,
    sendResetPassword: async ({ user, token }) => {
      await sendPasswordResetEmail(user, token);
    },
    revokeSessionsOnPasswordReset: true,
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
    useSecureCookies: isHttps,
  },
  // Google OAuth is only registered when both credentials exist — unset
  // credentials must never produce a broken login button or a 500 on click.
  socialProviders:
    env.googleClientId && env.googleClientSecret
      ? {
          google: {
            clientId: env.googleClientId,
            clientSecret: env.googleClientSecret,
          },
        }
      : {},
  plugins: [
    twoFactor({
      issuer: "Quotation Master",
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];