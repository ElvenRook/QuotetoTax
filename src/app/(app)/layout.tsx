import { requireOrgPage } from "@/server/org";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { business } = await requireOrgPage();
  return <AppShell businessName={business.name}>{children}</AppShell>;
}