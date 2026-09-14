import type { Metadata } from "next";
import { Suspense } from "react";
import { OAuthConnectorPage } from "@/components/import/OAuthConnectorPage";

export const metadata: Metadata = {
  title: "Import from Xero",
};

export default function XeroImportPage() {
  return (
    <Suspense>
      <OAuthConnectorPage provider="xero" />
    </Suspense>
  );
}
