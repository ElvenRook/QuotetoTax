import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EmailSettings } from "@/components/settings/EmailSettings";
import { getBusinessEmailConfigSafe } from "@/server/email-config";
import { emailStatusForBusiness } from "@/server/email-transport";
import { requireOrgPage } from "@/server/org";
import { can } from "@/server/rbac";
import { isInstallerManaged } from "@/lib/env";

export const metadata: Metadata = { title: "Email settings" };

export default async function EmailSettingsPage() {
  const orgCtx = await requireOrgPage();
  if (!can(orgCtx.role, "settings:read", orgCtx.customPermissions)) notFound();

  const [config, status] = await Promise.all([
    getBusinessEmailConfigSafe(orgCtx.businessId),
    emailStatusForBusiness(orgCtx.businessId),
  ]);

  return (
    <EmailSettings
      initialConfig={config}
      initialStatus={status}
      canEdit={can(orgCtx.role, "email:configure", orgCtx.customPermissions)}
      installerManaged={isInstallerManaged()}
      businessEmail={orgCtx.business.email ?? ""}
      businessName={orgCtx.business.name}
    />
  );
}
