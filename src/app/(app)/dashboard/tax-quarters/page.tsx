import type { Metadata } from "next";
import { TaxQuartersDashboard } from "@/components/dashboard/TaxQuartersDashboard";

export const metadata: Metadata = { title: "Tax Quarters Dashboard" };

export default function TaxQuartersPage() {
  return <TaxQuartersDashboard />;
}
