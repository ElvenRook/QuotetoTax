import type { Metadata } from "next";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
