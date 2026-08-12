import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/server/auth";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";
import type { Business } from "@prisma/client";

export async function getSession(): Promise<Session | null> {
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  return session;
}

export async function getCurrentUser() {
  const session = await getSession();
  return session?.user ?? null;
}

/** Server component / route handler guard. Redirects to sign-in when unauthenticated. */
export async function requireUser() {
  const session = await getSession();
  if (!session?.user) redirect("/auth/signin");
  return session;
}

/** Server component guard for the authenticated app: requires a business profile. */
export async function requireBusiness(): Promise<{
  session: Session;
  business: Business;
}> {
  const session = await requireUser();
  const business = await getBusinessByOwnerIdOrDefault(session.user.id);
  if (!business) redirect("/onboarding");
  return { session, business };
}

/**
 * Route-handler guard. Throws an ApiError instead of redirecting so the
 * handler can return a JSON 401.
 */
export async function requireApiUser(): Promise<Session> {
  const session = await getSession();
  if (!session?.user) throw new ApiError("Not signed in", 401);
  return session;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}