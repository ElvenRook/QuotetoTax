import "server-only";

import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { organization, twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { createAccessControl } from "better-auth/plugins/access";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/server/db";
import { env, assertEnvOk, devMfaBypassEnabled, isInstallerManaged } from "@/lib/env";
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

// Dev-only convenience: removes the twoFactor plugin (see devMfaBypassEnabled).
// Computed once at module load like the rest of the auth config.
const devMfaBypass = devMfaBypassEnabled();
// Installer-managed desktop installs have no mail server (see
// isInstallerManaged). Sign-up there is first-run account creation on the
// user's own machine, so the verification loop is short-circuited instead of
// leaving the only account permanently unverifiable.
const installerManaged = isInstallerManaged();
// Server modules can be evaluated more than once in dev (per-route module
// graphs), so gate the warning on the process-global to keep the log useful.
const mfaBypassWarned = globalThis as { __qttDevMfaBypassWarned?: boolean };
if (devMfaBypass && !mfaBypassWarned.__qttDevMfaBypassWarned) {
  mfaBypassWarned.__qttDevMfaBypassWarned = true;
  log("warn", "auth.dev_mfa_bypass_enabled", {
    hint: "DEV_MFA_BYPASS=1: mandatory MFA is OFF. Development only — ignored in every other NODE_ENV.",
  });
}

/**
 * Full plugin set. `twoFactor` is deliberately first so the dev bypass can drop
 * exactly that plugin at runtime (`slice(1)`). `pluginTuple` keeps the array a
 * mutable tuple with each plugin's inferred type: better-auth's plugin
 * augmentation relies on a tuple (see `InferPluginFieldFromTuple`), and a plain
 * array variable widens to a union, which erases `twoFactorEnabled`,
 * `activeOrganizationId` and `activeTeamId` from `Session`.
 */
const pluginTuple = <T extends [BetterAuthPlugin, ...BetterAuthPlugin[]]>(plugins: T): T => plugins;

const allAuthPlugins = pluginTuple([
  // The twoFactor plugin is what refuses to mint a session on password
  // sign-in (it returns `twoFactorRedirect` instead), so the dev bypass must
  // omit the plugin itself — flipping only the guards would leave local
  // sign-in stuck on a challenge that can no longer be completed. Production
  // and tests always include it (devMfaBypassEnabled clamps on NODE_ENV).
  twoFactor({
    issuer: "QuotetoTax",
    // Google-only accounts have no credential/password row at all. Without
    // this, /two-factor/enable would demand a password they cannot supply
    // and mandatory enrolment would be impossible for them. Credential
    // users are still challenged for their password (shouldRequirePassword
    // returns true whenever a password hash exists).
    allowPasswordless: true,
  }),
  // FIDO2 / WebAuthn passkeys. userVerification "required" means the
  // authenticator must prove a local user gesture AND possession of the
  // key for every ceremony — possession + gesture is two factors, which is
  // why a verified passkey satisfies MFA (see src/server/session.ts).
  // authenticatorAttachment is deliberately unset: platform passkeys
  // (Face ID / Touch ID / Windows Hello) and roaming USB/NFC security keys
  // are both accepted. residentKey "preferred" enables discoverable
  // credentials, which is what conditional UI (autofill) relies on.
  passkey({
    rpName: "QuotetoTax",
    authenticatorSelection: {
      userVerification: "required",
      residentKey: "preferred",
    },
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
]);

export const auth = betterAuth({
  appName: "QuotetoTax",
  database: prismaAdapter(db, { provider: "postgresql" }),
  secret: env.authSecret,
  baseURL: env.appUrl,
  // BS-01: the http:// twin of APP_URL and the LAN origins are dev-only —
  // buildTrustedOrigins gates both on NODE_ENV so production trusts only the
  // canonical APP_URL.
  trustedOrigins: buildTrustedOrigins(env.appUrl, getDevLanOrigins()),
  // Desktop installs (QTT_INSTALLER=1) mark the account verified at creation.
  // There is no transport to deliver the link and no second party to verify
  // against, so leaving emailVerified=false would make the session guards
  // (src/server/session.ts) bounce every page to /auth/verify-email forever.
  databaseHooks: {
    user: {
      create: {
        before: async (user) =>
          installerManaged ? { data: { ...user, emailVerified: true } } : undefined,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    // Hosted deployments must verify the address before the account works.
    // Desktop installs cannot send the link (no SMTP/Resend configured and no
    // third party to verify against), so they create accounts already usable.
    requireEmailVerification: !installerManaged,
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
    // Per-session MFA state (see prisma/schema.prisma `Session`). Exposed on
    // getSession() so the app gate can read it from the 60s cookie cache.
    // `input: false` is the load-bearing part: no client-supplied body can
    // ever set these, so only server code (the Better Auth route wrapper,
    // after a successful verification ceremony) can flip them.
    additionalFields: {
      mfaVerified: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
      mfaVerifiedAt: { type: "date", required: false, input: false },
      mfaMethod: { type: "string", required: false, input: false },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },
  // Endpoints removed at the router level (404 before any handler runs).
  //
  //  - /two-factor/disable: MFA is mandatory, so self-service removal must not
  //    exist. Recovery is backup codes or the operator reset script
  //    (scripts/reset-mfa.ts). Removing the endpoint entirely is stronger than
  //    a runtime check — there is no code path left to call.
  //  - /two-factor/send-otp + /verify-otp: the OTP provider was never
  //    configured (see the emailOTP note below), so these only ever returned
  //    an error. Dropping them shrinks the unauthenticated-ish surface.
  disabledPaths: [
    "/two-factor/disable",
    "/two-factor/send-otp",
    "/two-factor/verify-otp",
  ],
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
  // `slice(1)` drops the twoFactor plugin at runtime; the cast keeps the
  // tuple type so better-auth's plugin inference still augments Session/User.
  plugins: devMfaBypass
    ? (allAuthPlugins.slice(1) as unknown as typeof allAuthPlugins)
    : allAuthPlugins,
});

export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];
export { ac };
export type AppRole = "owner" | "admin" | "member";