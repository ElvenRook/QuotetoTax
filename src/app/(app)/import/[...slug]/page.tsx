import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CsvImportPage } from "@/components/import/CsvImportPage";
import { OAuthConnectorPage } from "@/components/import/OAuthConnectorPage";
import type { ImportType } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Provider pages (OAuth connectors)
// ---------------------------------------------------------------------------

const OAUTH_PROVIDERS = ["xero", "quickbooks", "freeagent"] as const;

const PROVIDER_META: Record<string, { title: string }> = {
  xero: { title: "Import from Xero" },
  quickbooks: { title: "Import from QuickBooks" },
  freeagent: { title: "Import from FreeAgent" },
};

// ---------------------------------------------------------------------------
// CSV import type configurations
// ---------------------------------------------------------------------------

const TYPE_CONFIGS: Record<
  ImportType,
  {
    label: string;
    description: string;
    extraBody?: Record<string, unknown>;
  }
> = {
  clients: {
    label: "Clients",
    description: "Import your client list from a CSV file. Each row becomes a new client record.",
  },
  invoices: {
    label: "Invoices",
    description:
      "Import historical invoices. Choose minimal (one row per invoice) or full (with line items) depth.",
  },
  quotes: {
    label: "Quotations",
    description: "Import past quotations with their status and client details.",
  },
  suppliers: {
    label: "Suppliers",
    description: "Import your supplier contacts for purchase order management.",
  },
  mileage: {
    label: "Mileage Logs",
    description: "Import mileage tracking records with automatic HMRC rate calculation.",
  },
  expenses: {
    label: "Expenses",
    description: "Import business expenses with HMRC category mapping.",
  },
  assets: {
    label: "Assets & Equipment",
    description: "Import your equipment and asset register with depreciation settings.",
  },
  certificates: {
    label: "Certificates",
    description: "Import inspection certificates (CP12, EICR, PAT, etc.) with expiry tracking.",
  },
  calendar: {
    label: "Calendar Events",
    description: "Import calendar events, site visits, and appointments.",
  },
  "purchase-orders": {
    label: "Purchase Orders",
    description: "Import purchase order history with supplier details and totals.",
  },
};

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const segment = slug[0];

  if (!segment) return { title: "Import Data" };

  // OAuth provider page
  if ((OAUTH_PROVIDERS as readonly string[]).includes(segment)) {
    return { title: PROVIDER_META[segment]?.title ?? "Import" };
  }

  // CSV import type page
  const config = TYPE_CONFIGS[segment as ImportType];
  if (!config) return { title: "Import — Not Found" };
  return { title: `Import ${config.label}` };
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function ImportSlugPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const segment = slug[0];

  if (!segment) notFound();

  // OAuth provider page: /import/xero, /import/quickbooks, /import/freeagent
  if ((OAUTH_PROVIDERS as readonly string[]).includes(segment)) {
    return (
      <Suspense>
        <OAuthConnectorPage provider={segment as "xero" | "quickbooks" | "freeagent"} />
      </Suspense>
    );
  }

  // CSV import type page: /import/clients, /import/invoices, etc.
  const config = TYPE_CONFIGS[segment as ImportType];
  if (!config) notFound();

  return (
    <CsvImportPage
      config={{
        type: segment as ImportType,
        label: config.label,
        description: config.description,
        extraBody: config.extraBody,
      }}
    />
  );
}
