"use client";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient, organizationClient, emailOTPClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  plugins: [twoFactorClient(), organizationClient(), emailOTPClient()],
});

export const {
  signIn,
  signUp,
  signOut,
  useSession,
  requestPasswordReset,
  resetPassword,
  listSessions,
  revokeSession,
  revokeSessions,
  revokeOtherSessions,
} = authClient;
export type AuthClient = typeof authClient;