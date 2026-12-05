import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupTwoFactor } from "@/components/auth/SetupTwoFactor";
import { getSession, sessionHasMfa } from "@/server/session";

export const metadata: Metadata = { title: "Set up two-factor authentication" };

export default async function SetupTwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getSession();
  // No session at all → there is nothing to enrol.
  if (!session?.user) redirect("/auth/signin");
  // Already verified, or already enrolled and just needs the challenge. The
  // dev-only bypass counts as verified.
  if (sessionHasMfa(session)) redirect("/dashboard");
  if (session.user.twoFactorEnabled) redirect("/auth/two-factor");

  const { next } = await searchParams;
  return <SetupTwoFactor next={next} />;
}
