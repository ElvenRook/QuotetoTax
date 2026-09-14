import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CsvImportPage } from "@/components/import/CsvImportPage";
import type { ImportType } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Type configurations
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
    description: "Import historical invoices. Choose minimal (one row per invoice) or full (with line items) depth.",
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
// Page
// ---------------------------------------------------------------------------

export async function generateMetadata({
  params,
}: {
  params: Promise<{ type: string }>;
}): Promise<Metadata> {
  const { type } = await params;
  const config = TYPE_CONFIGS[type as ImportType];
  if (!config) return { title: "Import — Not Found" };
  return { title: `Import ${config.label}` };
}

export default async function ImportTypePage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;

  if (!TYPE_CONFIGS[type as ImportType]) {
    notFound();
  }

  const config = TYPE_CONFIGS[type as ImportType];

  return (
    <CsvImportPage
      config={{
        type: type as ImportType,
        label: config.label,
        description: config.description,
        extraBody: config.extraBody,
      }}
    />
  );
}
