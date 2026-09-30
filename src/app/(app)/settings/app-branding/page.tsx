import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppBrandingManager } from "@/components/branding/AppBrandingManager";
import { isAppBrandingAdmin } from "@/server/app-branding";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "App branding" };

export default async function AppBrandingPage() {
  const session = await requireUser();
  if (!isAppBrandingAdmin(session.user.id)) notFound();

  return <AppBrandingManager />;
}