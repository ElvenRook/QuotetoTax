import "server-only";

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization, twoFactor } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/server/db";
import { env, assertEnvOk } from "@/lib/env";
import { sendPasswordResetEmail } from "@/server/email";
import { log } from "@/lib/log";
import { networkInterfaces } from "node:os";
import { buildTrustedOrigins } from "@/lib/trusted-origins";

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
  // member resource must exist for better-auth's remove-member endpoint
  // (`{ member: ["delete"] }`) — without it every role, including owner,
  // got 403 and members could never be evicted (audit R-02).
  member: ["create", "update", "delete"],
  timeTracking: ["create", "read", "update", "delete"],
  worker: ["create", "read", "update", "delete", "pay"],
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
    member: ["create", "update", "delete"],
    timeTracking: ["create", "read", "update", "delete"],
    worker: ["create", "read", "update", "delete", "pay"],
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
    worker: ["create", "read", "update", "delete", "pay"],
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
    worker: ["create", "read", "update", "pay"],
  }),
};

const isHttps = env.appUrl.startsWith("https://");

export const auth = betterAuth({
  appName: "QuotetoTax",
  database: prismaAdapter(db, { provider: "postgresql" }),
  secret: env.authSecret,
  baseURL: env.appUrl,
  // BS-01: the http:// twin of APP_URL and the LAN origins are dev-only —
  // buildTrustedOrigins gates both on NODE_ENV so production trusts only the
  // canonical APP_URL.
  trustedOrigins: buildTrustedOrigins(env.appUrl, getDevLanOrigins()),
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
        // returns 200 to the client — log it ourselves so host logs show
        // the real failure reason (SMTP auth, DNS, connection timeout, etc.)
        log("error", "email.reset_password_failed", {
          userId: user.id,
          error: e instanceof Error ? e.message : String(e),
        });
        throw e;
      }
    },
    revokeSessionsOnPasswordReset: true,
    // Existing email on sign-up: Better Auth returns the same generic 200 as a
    // new account (anti-enumeration) and runs this hook. Match the UI's
    // "check your inbox" claim with a real email — verification resend for
    // unverified users, quiet account-exists notice for verified ones —
    // without ever changing the HTTP response.
    onExistingUserSignUp: async ({ user }) => {
      try {
        const { handleExistingSignUpEmails } = await import("@/server/email-senders");
        await handleExistingSignUpEmails(user);
      } catch (e) {
        // runInBackgroundOrAwait swallows this — log so the host logs show the cause.
        log("error", "email.existing_signup_failed", {
          userId: user.id,
          error: e instanceof Error ? e.message : String(e),
        });
        throw e;
      }
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url, token }) => {
      const { sendVerificationEmail } = await import("@/server/email-senders");
      await sendVerificationEmail(user, url, token);
    },
    callbackURL: "/dashboard",
    expiresIn: 3600, // 1 hour
    autoSignInAfterVerification: true,
    // Default is false — sign-in with an unverified email would throw
    // EMAIL_NOT_VERIFIED without sending anything, then the UI redirects to
    // /auth/verify-email whose copy promises an email. Send it here so the
    // claim is true (password was already verified before this runs).
    sendOnSignIn: true,
  },
  session: {
    // Absolute lifetime (12h default): a session row's expiresAt is fixed at
    // creation and NEVER extended — disableSessionRefresh turns off the
    // sliding updateAge refresh entirely. Expiry is therefore enforced by
    // better-auth (expiresAt) plus our own idle check in server/session.ts.
    expiresIn: env.sessionMaxAge,
    disableSessionRefresh: true,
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
    // emailOTP removed: no UI uses it, and its /sign-in/email-otp endpoint
    // could mint sessions for unverified users (OTP possession auto-promotes
    // emailVerified, and new users are created pre-verified). Change-email
    // via OTP was never wired up either. Re-add only with a disableSignUp
    // gate and a real UI that needs it.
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
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];
export { ac };
export type AppRole = "owner" | "admin" | "member";