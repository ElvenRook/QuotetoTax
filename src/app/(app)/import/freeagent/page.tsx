import type { Metadata } from "next";
import { Suspense } from "react";
import { OAuthConnectorPage } from "@/components/import/OAuthConnectorPage";

export const metadata: Metadata = {
  title: "Import from FreeAgent",
};

export default function FreeAgentImportPage() {
  return (
    <Suspense>
      <OAuthConnectorPage provider="freeagent" />
    </Suspense>
  );
}
