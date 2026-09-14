import type { Metadata } from "next";
import { ImportHub } from "@/components/import/ImportHub";

export const metadata: Metadata = { title: "Import Data" };

export default function ImportPage() {
  return <ImportHub />;
}
