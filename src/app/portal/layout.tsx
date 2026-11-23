import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { extractPortalToken, validatePortalSession, PORTAL_SESSION_COOKIE } from "@/server/client-auth";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { PortalShell } from "@/components/portal/PortalShell";

export const metadata: Metadata = {
  title: "Client Portal",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Portal layout — renders the full portal shell for authenticated users,
 * and a minimal wrapper for login/verify pages.
 */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  const token = extractPortalToken(`qtt.portal-session=${rawToken ?? ""}`);

  const ctx = token ? await validatePortalSession(token) : null;

  if (!ctx) {
    return (
      <div className="min-h-dvh bg-gray-50">
        {children}
      </div>
    );
  }

  // Fetch client info for the shell
  const client = await db.client.findFirst({
    where: { id: ctx.clientId, businessId: ctx.businessId, deletedAt: null },
    select: {
      id: true,
      name: true,
      companyName: true,
      business: { select: { name: true } },
    },
  });

  if (!client) {
    return (
      <div className="min-h-dvh bg-gray-50">
        {children}
      </div>
    );
  }

  return (
    <PortalShell
      clientName={client.companyName || client.name}
      businessName={client.business.name}
      supportEmail={env.supportEmail}
    >
      {children}
    </PortalShell>
  );
}
