// Route lists shared by the local-only responsive audit + sweep specs, and by
// the WCAG 2.2 AA axe suite (tests/e2e/a11y.spec.ts).
// Keep in sync when a new main app screen lands.

export const APP_SCREENS = [
  "/dashboard",
  "/dashboard/tax-quarters",
  "/clients",
  "/clients/new",
  "/quotations",
  "/quotations/new",
  "/invoices",
  "/invoices/new",
  "/credit-notes",
  "/recurring-invoices",
  "/calendar",
  "/expenses",
  "/mileage",
  "/jobs",
  "/workers",
  "/workers/new",
  "/bank-imports",
  "/receipts",
  "/import",
  "/certificates",
  "/purchase-orders",
  "/suppliers",
  "/self-assessment",
  "/cis",
  "/vat",
  "/time-tracking",
  "/assets",
  "/settings",
  "/settings/email",
  "/settings/security",
  "/settings/team",
  "/help",
  "/help/getting-started",
  "/privacy",
  "/terms",
];

export const PUBLIC_SCREENS = ["/auth/signin", "/privacy", "/terms"];
