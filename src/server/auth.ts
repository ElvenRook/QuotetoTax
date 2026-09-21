import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization, twoFactor, emailOTP } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { db } from "@/server/db";
import { env, assertEnvOk } from "@/lib/env";
import { sendPasswordResetEmail } from "@/server/email";
import { log } from "@/lib/log";
import { networkInterfaces } from "node:os";

assertEnvOk();

// In development, also trust the LAN IP for mobile testing.
function getDevLanOrigins(): string[] {
  if (process.env.NODE_ENV !== "development") return [];
  const origins: string[] = [
    "http://localhost:3000",
    "http://localhost:3001",
  ];
  for (const iface of Object.values(networkInterfaces())) {
    for (const info of iface ?? []) {
      if (info.family === "IPv4" && !info.internal) {
        origins.push(`https://${info.address}:3001`);
        origins.push(`http://${info.address}:3001`);
        origins.push(`https://${info.address}:3000`);
        origins.push(`http://${info.address}:3000`);
      }
    }
  }
  return origins;
}

// ---------------------------------------------------------------------------
// RBAC — role → permission matrix
// ---------------------------------------------------------------------------

const ac = createAccessControl({
  quotation: ["create", "read", "update", "delete"],
  invoice: ["create", "read", "update", "delete"],
  client: ["create", "read", "update", "delete"],
  calendar: ["create", "read", "update", "delete"],
  settings: ["create", "read", "update", "delete"],
  team: ["create", "read", "update", "delete"],
  expense: ["create", "read", "update", "delete"],
  mileage: ["create", "read", "update", "delete"],
  job: ["create", "read", "update", "delete"],
  asset: ["create", "read", "update", "delete"],
  bank: ["create", "read", "update", "delete"],
  receipt: ["create", "read", "update", "delete"],
  vat: ["create", "read", "update", "delete"],
  cis: ["create", "read", "update", "delete"],
  tax: ["create", "read", "update", "delete"],
  recurringInvoice: ["create", "read", "update", "delete"],
  floorPlan: ["create", "read", "update", "delete"],
  audit: ["read"],
  invitation: ["create", "cancel"],
  timeTracking: ["create", "read", "update", "delete"],
});

export const roles = {
  owner: ac.newRole({
    quotation: ["create", "read", "update", "delete"],
    invoice: ["create", "read", "update", "delete"],
    client: ["create", "read", "update", "delete"],
    calendar: ["create", "read", "update", "delete"],
    settings: ["create", "read", "update", "delete"],
    team: ["create", "read", "update", "delete"],
    expense: ["create", "read", "update", "delete"],
    mileage: ["create", "read", "update", "delete"],
    job: ["create", "read", "update", "delete"],
    asset: ["create", "read", "update", "delete"],
    bank: ["create", "read", "update", "delete"],
    receipt: ["create", "read", "update", "delete"],
    vat: ["create", "read", "update", "delete"],
    cis: ["create", "read", "update", "delete"],
    tax: ["create", "read", "update", "delete"],
    recurringInvoice: ["create", "read", "update", "delete"],
    floorPlan: ["create", "read", "update", "delete"],
    audit: ["read"],
    invitation: ["create", "cancel"],
    timeTracking: ["create", "read", "update", "delete"],
  }),
  admin: ac.newRole({
    quotation: ["create", "read", "update", "delete"],
    invoice: ["create", "read", "update", "delete"],
    client: ["create", "read", "update", "delete"],
    calendar: ["create", "read", "update", "delete"],
    settings: ["read"],
    team: ["create", "read", "update"],
    expense: ["create", "read", "update", "delete"],
    mileage: ["create", "read", "update", "delete"],
    job: ["create", "read", "update", "delete"],
    asset: ["create", "read", "update", "delete"],
    bank: ["create", "read", "update", "delete"],
    receipt: ["create", "read", "update", "delete"],
    vat: ["create", "read", "update", "delete"],
    cis: ["create", "read", "update", "delete"],
    tax: ["read"],
    recurringInvoice: ["create", "read", "update", "delete"],
    floorPlan: ["create", "read", "update", "delete"],
    audit: ["read"],
    invitation: ["create", "cancel"],
    timeTracking: ["create", "read", "update", "delete"],
  }),
  member: ac.newRole({
    quotation: ["create", "read", "update"],
    invoice: ["create", "read"],
    client: ["create", "read"],
    calendar: ["create", "read", "update"],
    settings: [],
    team: ["read"],
    expense: ["create", "read", "update"],
    mileage: ["create", "read", "update"],
    job: ["create", "read", "update"],
    asset: ["read"],
    bank: ["read"],
    receipt: ["create", "read"],
    vat: ["read"],
    cis: ["read"],
    tax: ["read"],
    recurringInvoice: ["create", "read"],
    floorPlan: ["create", "read", "update"],
    invitation: [],
    timeTracking: ["create", "read", "update"],
  }),
};

const isHttps = env.appUrl.startsWith("https://");

export const auth = betterAuth({
  appName: "QuotetoTax",
  database: prismaAdapter(db, { provider: "postgresql" }),
  secret: env.authSecret,
  baseURL: env.appUrl,
  trustedOrigins: [
    env.appUrl,
    // Also trust the HTTP variant so the dev HTTPS redirect (port 3000→3001)
    // doesn't break if the browser briefly hits the HTTP origin.
    env.appUrl.replace("https://", "http://"),
    // In development, also trust the LAN IP for mobile testing.
    ...getDevLanOrigins(),
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: true,
    autoSignIn: true,
    sendResetPassword: async ({ user, token }) => {
      try {
        await sendPasswordResetEmail(user, token);
      } catch (e) {
        // Better Auth's runInBackgroundOrAwait swallows this error and still
        // returns 200 to the client — log it ourselves so Railway logs show
        // the real failure reason (SMTP auth, DNS, connection timeout, etc.)
        log("error", "email.reset_password_failed", {
          userId: user.id,
          error: e instanceof Error ? e.message : String(e),
        });
        throw e;
      }
    },
    revokeSessionsOnPasswordReset: true,
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url, token }) => {
      const { sendVerificationEmail } = await import("@/server/email-senders");
      const callbackURL = "/dashboard";
      const separator = url.includes("?") ? "&" : "?";
      const urlWithRedirect = `${url}${separator}callbackURL=${encodeURIComponent(callbackURL)}`;
      await sendVerificationEmail(user, urlWithRedirect, token);
    },
    expiresIn: 3600, // 1 hour
    autoSignInAfterVerification: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days absolute max
    updateAge: 60 * 60 * 24, // refresh sliding once/day
    freshAge: 60 * 60 * 12, // sensitive ops require session < 12h old
    cookieCache: { enabled: true, maxAge: 1 * 60 },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },
  advanced: {
    cookiePrefix: "qtt",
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
      issuer: "QuotetoTax",
    }),
    emailOTP({
      sendVerificationOTP: async ({ email, otp, type }) => {
        const { sendVerificationOtp } = await import("@/server/email-senders");
        await sendVerificationOtp(email, otp, type);
      },
      otpLength: 6,
      expiresIn: 300, // 5 minutes
      storeOTP: "hashed",
      allowedAttempts: 5,
      changeEmail: {
        enabled: true,
        verifyCurrentEmail: true,
      },
    }),
    organization({
      ac,
      roles,
      teams: { enabled: true },
      invitationExpiresIn: 48 * 60 * 60, // 48 hours
      sendInvitationEmail: async (data) => {
        const { sendTeamInvitationEmail } = await import("@/server/email-senders");
        const acceptUrl = `${env.appUrl}/auth/accept-invitation?id=${data.id}`;
        await sendTeamInvitationEmail(
          data.email,
          data.organization.name,
          data.role,
          acceptUrl,
          data.invitation.expiresAt,
        );
      },
      organizationHooks: {
        afterAddTeamMember: async (data) => {
          const { recountTeamMembers } = await import("@/server/teams");
          await recountTeamMembers(data.team.id);

          // Notify the new team member
          try {
            const { createNotification, NOTIFICATION_TYPES } = await import("@/server/notifications");
            const memberUser = (data as { member?: { userId?: string }; user?: { id?: string } });
            const newUserId = memberUser.member?.userId ?? memberUser.user?.id;
            if (newUserId) {
              createNotification({
                userId: newUserId,
                organizationId: data.team.organizationId,
                actorId: null,
                type: NOTIFICATION_TYPES.TEAM_JOINED,
                title: "You joined the team",
                body: `You are now a member of ${data.team.name ?? "the team"}.`,
              });
            }
          } catch {
            // best-effort — don't break the auth hook
          }
        },
        afterRemoveTeamMember: async (data) => {
          const { recountTeamMembers } = await import("@/server/teams");
          await recountTeamMembers(data.team.id);
        },
      },
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];
export { ac };
export type AppRole = "owner" | "admin" | "member";