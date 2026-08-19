import type { Metadata } from "next";
import { Help } from "@/components/help/Help";

export const metadata: Metadata = { title: "Help & guides" };

export default function HelpPage() {
  return <Help />;
}