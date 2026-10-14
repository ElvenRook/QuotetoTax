"use client";

import Link from "next/link";
import {
  Users,
  ReceiptText,
  FileText,
  Truck,
  Car,
  Wallet,
  Package,
  Shield,
  CalendarDays,
  ShoppingCart,
  ExternalLink,
  Upload,
  Link2,
} from "lucide-react";
import { PageHeader, Card } from "@/components/ui/display";
import { cn } from "@/lib/cn";

// ---------------------------------------------------------------------------
// Import card definitions
// ---------------------------------------------------------------------------

interface ImportCard {
  type: string;
  label: string;
  description: string;
  icon: typeof Users;
  href: string;
  status: "available" | "coming-soon";
  category: "core" | "supporting" | "accounting";
}

const IMPORT_CARDS: ImportCard[] = [
  // Core data imports
  {
    type: "clients",
    label: "Clients",
    description: "Import your client list from CSV",
    icon: Users,
    href: "/import/clients",
    status: "available",
    category: "core",
  },
  {
    type: "invoices",
    label: "Invoices",
    description: "Import historical invoices",
    icon: ReceiptText,
    href: "/import/invoices",
    status: "available",
    category: "core",
  },
  {
    type: "quotes",
    label: "Quotations",
    description: "Import past quotations",
    icon: FileText,
    href: "/import/quotes",
    status: "available",
    category: "core",
  },
  {
    type: "suppliers",
    label: "Suppliers",
    description: "Import your supplier contacts",
    icon: Truck,
    href: "/import/suppliers",
    status: "available",
    category: "core",
  },

  // Supporting data imports
  {
    type: "mileage",
    label: "Mileage Logs",
    description: "Import mileage tracking records",
    icon: Car,
    href: "/import/mileage",
    status: "available",
    category: "supporting",
  },
  {
    type: "expenses",
    label: "Expenses",
    description: "Import business expenses",
    icon: Wallet,
    href: "/import/expenses",
    status: "available",
    category: "supporting",
  },
  {
    type: "assets",
    label: "Assets",
    description: "Import equipment and assets",
    icon: Package,
    href: "/import/assets",
    status: "available",
    category: "supporting",
  },
  {
    type: "certificates",
    label: "Certificates",
    description: "Import inspection certificates",
    icon: Shield,
    href: "/import/certificates",
    status: "available",
    category: "supporting",
  },
  {
    type: "calendar",
    label: "Calendar",
    description: "Import calendar events",
    icon: CalendarDays,
    href: "/import/calendar",
    status: "available",
    category: "supporting",
  },
  {
    type: "purchase-orders",
    label: "Purchase Orders",
    description: "Import purchase order history",
    icon: ShoppingCart,
    href: "/import/purchase-orders",
    status: "available",
    category: "supporting",
  },
];

// ---------------------------------------------------------------------------
// Accounting software connectors
// ---------------------------------------------------------------------------

const OAUTH_CARDS: ImportCard[] = [
  {
    type: "xero",
    label: "Xero",
    description: "Connect your Xero account to import contacts, invoices, and bills",
    icon: Link2,
    href: "/import/xero",
    status: "available",
    category: "accounting",
  },
  {
    type: "quickbooks",
    label: "QuickBooks",
    description: "Import from QuickBooks Online — customers, invoices, and bills",
    icon: Link2,
    href: "/import/quickbooks",
    status: "available",
    category: "accounting",
  },
  {
    type: "freeagent",
    label: "FreeAgent",
    description: "Import from FreeAgent — contacts, invoices, and bills (UK-focused)",
    icon: Link2,
    href: "/import/freeagent",
    status: "available",
    category: "accounting",
  },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ImportHub() {
  const coreCards = IMPORT_CARDS.filter((c) => c.category === "core");
  const supportingCards = IMPORT_CARDS.filter((c) => c.category === "supporting");
  const accountingCards = OAUTH_CARDS;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Import your data"
        description="Migrating from another system? Import your clients, invoices, and more."
        icon={<Upload className="size-6" aria-hidden />}
      />

      {/* Core data imports */}
      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          Core Data
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {coreCards.map((card) => (
            <ImportCardItem key={card.type} card={card} />
          ))}
        </div>
      </section>

      {/* Supporting data imports */}
      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          Supporting Data
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {supportingCards.map((card) => (
            <ImportCardItem key={card.type} card={card} />
          ))}
        </div>
      </section>

      {/* Accounting software connectors */}
      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          Import from Accounting Software
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accountingCards.map((card) => (
            <ImportCardItem key={card.type} card={card} />
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ImportCardItem({ card }: { card: ImportCard }) {
  const Icon = card.icon;
  const isAvailable = card.status === "available";

  return (
    <Link href={isAvailable ? card.href : "#"} className="block">
      <Card
        hoverable={isAvailable}
        className={cn(
          "group flex items-start gap-4 p-5 transition-all",
          isAvailable
            ? "cursor-pointer hover:border-primary-300 hover:shadow-md dark:hover:border-primary-700"
            : "opacity-60",
        )}
      >
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400">
          <Icon className="size-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              {card.label}
            </h3>
            {isAvailable && (
              <ExternalLink className="size-3.5 text-text-muted opacity-0 transition-opacity group-hover:opacity-100 dark:text-zinc-400" />
            )}
            {!isAvailable && (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-400">
                Coming soon
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {card.description}
          </p>
        </div>
      </Card>
    </Link>
  );
}


