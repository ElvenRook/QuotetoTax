/**
 * Built-in RBAC permission presets.
 *
 * Each preset defines a label, description, and the set of permissions
 * that should be granted when the owner applies it to a team member.
 *
 * All presets use "member" as the base role — custom permissions layer
 * on top to provide the exact access needed without inheriting the
 * full admin matrix.
 */

export interface RbacPreset {
  id: string;
  label: string;
  description: string;
  /** The base Better Auth role to set when applying this preset. */
  baseRole: "member";
  /** Permissions to grant (replaces all existing custom permissions). */
  permissions: string[];
}

export const RBAC_PRESETS: RbacPreset[] = [
  {
    id: "invoicing-admin",
    label: "Invoicing Admin",
    description: "Full quotation and invoice management with client read access.",
    baseRole: "member",
    permissions: [
      // Quotations
      "quotation:create", "quotation:read", "quotation:update", "quotation:delete",
      // Invoices (includes credit notes)
      "invoice:create", "invoice:read", "invoice:update", "invoice:delete",
      // Recurring invoices
      "recurringInvoice:create", "recurringInvoice:read", "recurringInvoice:update", "recurringInvoice:delete",
      // Clients
      "client:read",
      // Jobs (read-only for context)
      "job:read",
      // Visibility
      "dashboard:visibility", "quotations:visibility", "invoices:visibility",
      "recurringInvoices:visibility", "clients:visibility", "jobs:visibility", "settings:visibility",
    ],
  },
  {
    id: "accounts",
    label: "Accounts",
    description: "View invoices, manage VAT/CIS/tax, and review expenses.",
    baseRole: "member",
    permissions: [
      // Invoices (read-only)
      "invoice:read",
      // VAT
      "vat:read", "vat:create", "vat:update",
      // CIS
      "cis:read", "cis:create", "cis:update",
      // Tax
      "tax:read",
      // Bank
      "bank:read",
      // Expenses (read-only)
      "expense:read",
      // Self Assessment
      "selfAssessment:read",
      // Audit trail
      "audit:read",
      // Workers (read-only — review casual labour costs)
      "worker:read",
      // Visibility
      "dashboard:visibility", "invoices:visibility", "vat:visibility",
      "cis:visibility", "selfAssessment:visibility", "expenses:visibility",
      "bank-imports:visibility", "workers:visibility", "settings:visibility",
    ],
  },
  {
    id: "estimator",
    label: "Estimator",
    description: "Create and manage quotations with job and asset context.",
    baseRole: "member",
    permissions: [
      // Quotations
      "quotation:create", "quotation:read", "quotation:update",
      // Clients
      "client:create", "client:read",
      // Jobs
      "job:read",
      // Assets
      "asset:read",
      // Calendar
      "calendar:create", "calendar:read", "calendar:update",
      // Visibility
      "dashboard:visibility", "quotations:visibility", "clients:visibility",
      "jobs:visibility", "assets:visibility", "calendar:visibility", "settings:visibility",
    ],
  },
  {
    id: "field-worker",
    label: "Field Worker",
    description: "Log jobs, expenses, mileage, and time on site.",
    baseRole: "member",
    permissions: [
      // Jobs
      "job:create", "job:read", "job:update",
      // Expenses
      "expense:create", "expense:read", "expense:update",
      // Mileage
      "mileage:create", "mileage:read", "mileage:update",
      // Time tracking
      "timeTracking:create", "timeTracking:read", "timeTracking:update",
      // Calendar
      "calendar:create", "calendar:read", "calendar:update",
      // Receipts
      "receipt:create", "receipt:read",
      // Workers (casual labour — log shifts, record payments)
      "worker:create", "worker:read", "worker:update", "worker:pay",
      // Visibility
      "calendar:visibility", "jobs:visibility", "expenses:visibility",
      "mileage:visibility", "timeTracking:visibility", "workers:visibility",
      "settings:visibility",
    ],
  },
  {
    id: "credit-notes-admin",
    label: "Credit Notes Admin",
    description: "Full invoice and credit note management with client read access.",
    baseRole: "member",
    permissions: [
      // Invoices (full CRUD — includes credit notes)
      "invoice:create", "invoice:read", "invoice:update", "invoice:delete",
      // Clients
      "client:read",
      // Visibility
      "dashboard:visibility", "invoices:visibility", "clients:visibility", "settings:visibility",
    ],
  },
  {
    id: "read-only",
    label: "Read Only",
    description: "View-only access across quotations, invoices, clients, and jobs.",
    baseRole: "member",
    permissions: [
      // Quotations
      "quotation:read",
      // Invoices
      "invoice:read",
      // Clients
      "client:read",
      // Jobs
      "job:read",
      // Calendar
      "calendar:read",
      // Expenses
      "expense:read",
      // Audit
      "audit:read",
      // Visibility
      "dashboard:visibility", "quotations:visibility", "invoices:visibility",
      "clients:visibility", "calendar:visibility", "expenses:visibility",
      "jobs:visibility", "settings:visibility",
    ],
  },
];

/** Find a preset by its ID. Returns undefined if no match (i.e. "Custom"). */
export function findPreset(id: string): RbacPreset | undefined {
  return RBAC_PRESETS.find((p) => p.id === id);
}

/**
 * Check if a set of permissions matches a preset exactly.
 * Returns the preset ID or "custom" if no match.
 */
export function matchPreset(permissions: string[]): string {
  const sorted = [...permissions].sort();
  for (const preset of RBAC_PRESETS) {
    const presetSorted = [...preset.permissions].sort();
    if (
      sorted.length === presetSorted.length &&
      sorted.every((p, i) => p === presetSorted[i])
    ) {
      return preset.id;
    }
  }
  return "custom";
}
