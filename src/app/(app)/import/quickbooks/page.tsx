import type { Metadata } from "next";
import { Suspense } from "react";
import { OAuthConnectorPage } from "@/components/import/OAuthConnectorPage";

export const metadata: Metadata = {
  title: "Import from QuickBooks",
};

export default function QuickBooksImportPage() {
  return (
    <Suspense>
      <OAuthConnectorPage provider="quickbooks" />
    </Suspense>
  );
}
