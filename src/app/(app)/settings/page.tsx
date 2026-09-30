import type { Metadata } from "next";
import { Settings } from "@/components/settings/Settings";
import { isAppBrandingAdmin } from "@/server/app-branding";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const session = await getSession();
  const canManageAppBranding = Boolean(session?.user && isAppBrandingAdmin(session.user.id));
  return <Settings canManageAppBranding={canManageAppBranding} />;
}
