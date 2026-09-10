import "server-only";

import { NextRequest } from "next/server";
import { extractPortalToken, validatePortalSession } from "@/server/client-auth";

export interface PortalContext {
  clientId: string;
  businessId: string;
  organizationId: string;
}

/**
 * Validate the portal session from a request's cookies.
 * Returns the client scoping context, or null if not authenticated.
 * Use this in every portal API route to enforce tenant isolation.
 */
export async function requirePortalSession(req: NextRequest): Promise<PortalContext | null> {
  const cookieHeader = req.headers.get("cookie");
  const token = extractPortalToken(cookieHeader);
  if (!token) return null;
  return validatePortalSession(token);
}
