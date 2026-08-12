import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/server/session";
import { getBusinessByOwnerIdOrDefault } from "@/server/businesses";

export const metadata: Metadata = { title: "Home" };

export default async function Home() {
  const session = await getSession();
  if (!session?.user) redirect("/auth/signin");
  const business = await getBusinessByOwnerIdOrDefault(session.user.id);
  redirect(business ? "/dashboard" : "/onboarding");
}