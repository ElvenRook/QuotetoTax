import { requireBusiness } from "@/server/session";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { business } = await requireBusiness();
  return <AppShell businessName={business.name}>{children}</AppShell>;
}