import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TwoFactorChallenge } from "@/components/auth/TwoFactorChallenge";
import { getSession, sessionHasMfa } from "@/server/session";

export const metadata: Metadata = { title: "Two-factor verification" };

export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getSession();
  // Already through the gate — no reason to show a challenge. `sessionHasMfa`
  // also covers the dev-only bypass.
  if (session && sessionHasMfa(session)) redirect("/dashboard");
  // Signed in but never enrolled: there is nothing to challenge yet.
  if (session && !session.user.twoFactorEnabled) redirect("/auth/setup-2fa");

  const { next } = await searchParams;
  return <TwoFactorChallenge next={next} />;
}
