import { requireOrgPage } from "@/server/org";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { business, uaChanged, role, customPermissions } = await requireOrgPage();
  return (
    <AppShell
      businessName={business.name}
      uaChanged={uaChanged}
      role={role}
      customPermissions={customPermissions}
    >
      {children}
    </AppShell>
  );
}