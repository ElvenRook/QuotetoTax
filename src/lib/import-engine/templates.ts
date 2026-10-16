/**
 * CSV template definitions for every import type.
 *
 * Each template defines:
 * - Column headers (with required flag)
 * - 2–3 example rows
 *
 * Used for:
 * - "Download template" buttons on import pages
 * - Header mapping auto-detection
 * - Documentation / onboarding
 */

import type { CsvTemplate, ImportType } from "./types";
import { csvEscape } from "@/lib/csv";

// ---------------------------------------------------------------------------
// Template registry
// ---------------------------------------------------------------------------

const templates: Record<ImportType, CsvTemplate> = {
  // =========================================================================
  // Clients
  // =========================================================================
  clients: {
    type: "clients",
    name: "Client Import Template",
    headers: [
      { label: "Name", required: true },
      { label: "Company Name", required: false },
      { label: "Email", required: false },
      { label: "Phone", required: false },
      { label: "Mobile", required: false },
      { label: "Website", required: false },
      { label: "VAT Number", required: false },
      { label: "Address Line 1", required: false },
      { label: "Address Line 2", required: false },
      { label: "City", required: false },
      { label: "County", required: false },
      { label: "Postcode", required: false },
      { label: "Notes", required: false },
    ],
    exampleRows: [
      ["Acme Roofing", "Acme Roofing Ltd", "info@acme.co.uk", "01171234567", "07700900123", "acme.co.uk", "GB123456789", "10 Down Street", "", "Bristol", "Avon", "BS1 1AA", "Main contractor"],
      ["Smith Construction", "", "john@smith.co.uk", "01219876543", "", "", "", "45 High Road", "", "Birmingham", "", "B5 4TZ", ""],
    ],
  },

  // =========================================================================
  // Invoices (Minimal)
  // =========================================================================
  invoices: {
    type: "invoices",
    name: "Invoice Import Template (Minimal)",
    headers: [
      { label: "Client Name", required: true },
      { label: "Invoice Number", required: true },
      { label: "Issue Date", required: true },
      { label: "Due Date", required: true },
      { label: "Total (£)", required: true },
      { label: "Status", required: true },
      { label: "Amount Paid (£)", required: false },
    ],
    exampleRows: [
      ["Acme Roofing", "INV-0001", "15/01/2026", "14/02/2026", "1250.00", "Paid", "1250.00"],
      ["Smith Construction", "INV-0002", "20/01/2026", "19/02/2026", "3500.00", "Unpaid", "0.00"],
      ["Johnson Builders", "INV-0003", "01/02/2026", "03/03/2026", "750.00", "Overdue", "0.00"],
    ],
  },

  // =========================================================================
  // Quotations
  // =========================================================================
  quotes: {
    type: "quotes",
    name: "Quotation Import Template",
    headers: [
      { label: "Client Name", required: true },
      { label: "Quote Number", required: true },
      { label: "Title", required: true },
      { label: "Status", required: true },
      { label: "Issue Date", required: true },
      { label: "Total (£)", required: false },
      { label: "Accepted Date", required: false },
      { label: "Rejected Date", required: false },
      { label: "Notes", required: false },
    ],
    exampleRows: [
      ["Acme Roofing", "QT-0001", "Kitchen extension", "Accepted", "01/12/2025", "15000.00", "15/12/2025", "", ""],
      ["Smith Construction", "QT-0002", "Bathroom refit", "Rejected", "10/01/2026", "8500.00", "", "20/01/2026", "Too expensive"],
      ["Johnson Builders", "QT-0003", "Loft conversion", "Sent", "01/02/2026", "22000.00", "", "", ""],
    ],
  },

  // =========================================================================
  // Suppliers
  // =========================================================================
  suppliers: {
    type: "suppliers",
    name: "Supplier Import Template",
    headers: [
      { label: "Name", required: true },
      { label: "Contact Name", required: false },
      { label: "Email", required: false },
      { label: "Phone", required: false },
      { label: "Address Line 1", required: false },
      { label: "City", required: false },
      { label: "Postcode", required: false },
      { label: "VAT Number", required: false },
      { label: "Website", required: false },
      { label: "Notes", required: false },
    ],
    exampleRows: [
      ["Screwfix", "Trade Counter", "orders@screwfix.com", "08001234567", "Unit 5 trading estate", "Bristol", "BS1 1AA", "GB123456789", "screwfix.com", "Main materials supplier"],
      ["Travis Perkins", "Counter", "", "08009876543", "Depot road", "Bristol", "BS2 2BB", "", "travisperkins.co.uk", ""],
      ["Local Electrician Supplies", "Dave", "dave@les.com", "01171234567", "10 High Street", "Bristol", "BS3 4AB", "", "", "Wholesaler"],
    ],
  },

  // =========================================================================
  // Mileage
  // =========================================================================
  mileage: {
    type: "mileage",
    name: "Mileage Import Template",
    headers: [
      { label: "Date", required: true },
      { label: "From", required: true },
      { label: "To", required: true },
      { label: "Purpose", required: true },
      { label: "Distance (miles)", required: true },
      { label: "Vehicle Type", required: false },
      { label: "Rate per Mile (£)", required: false },
      { label: "Notes", required: false },
    ],
    exampleRows: [
      ["15/01/2026", "BS1 1AA", "BS2 2BB", "Client visit - Acme Roofing", "12.5", "car", "0.45", "Site survey"],
      ["20/01/2026", "BS2 2BB", "BS1 1AA", "Return from Smith Construction", "12.5", "car", "0.45", ""],
      ["01/02/2026", "Home", "Screwfix depot", "Materials collection", "8.0", "car", "0.45", "For QT-0003"],
    ],
  },

  // =========================================================================
  // Expenses
  // =========================================================================
  expenses: {
    type: "expenses",
    name: "Expense Import Template",
    headers: [
      { label: "Date", required: true },
      { label: "Description", required: true },
      { label: "Amount (£)", required: true },
      { label: "HMRC Category", required: false },
      { label: "VAT Rate", required: false },
    ],
    exampleRows: [
      ["15/01/2026", "Screwfix materials - roof tiles", "245.50", "Materials", "20"],
      ["20/01/2026", "Fuel - client visit", "65.00", "Travel costs", ""],
      ["01/02/2026", "Phone bill - January", "45.00", "Telephone", "20"],
      ["15/02/2026", "Software subscription - monthly", "29.99", "Software", ""],
    ],
  },

  // =========================================================================
  // Assets
  // =========================================================================
  assets: {
    type: "assets",
    name: "Asset Import Template",
    headers: [
      { label: "Name", required: true },
      { label: "Description", required: false },
      { label: "Purchase Date", required: false },
      { label: "Cost (£)", required: true },
      { label: "Depreciation Method", required: false },
      { label: "Useful Life (months)", required: false },
      { label: "Status", required: false },
    ],
    exampleRows: [
      ["Makita DHP484Z", "Cordless combi drill", "01/03/2025", "350.00", "STRAIGHT_LINE", "60", "ACTIVE"],
      ["Ford Transit Custom", "2020 plate van", "15/06/2020", "28000.00", "STRAIGHT_LINE", "84", "ACTIVE"],
      ["Scaffolding set", "10m alloy scaffold", "01/01/2024", "2500.00", "STRAIGHT_LINE", "60", "ACTIVE"],
    ],
  },

  // =========================================================================
  // Certificates
  // =========================================================================
  certificates: {
    type: "certificates",
    name: "Certificate Import Template",
    headers: [
      { label: "Certificate Type", required: true },
      { label: "Certificate Number", required: true },
      { label: "Inspection Date", required: true },
      { label: "Valid Until", required: false },
      { label: "Property Address", required: false },
      { label: "Client Name", required: false },
      { label: "Engineer Name", required: false },
      { label: "Status", required: false },
    ],
    exampleRows: [
      ["CP12", "GAS-2026-001", "15/01/2026", "15/01/2027", "123 Main St", "Acme Roofing", "John Smith", "COMPLETED"],
      ["EICR", "EICR-2026-001", "20/01/2026", "20/02/2029", "456 Oak Ave", "Smith Construction", "Jane Doe", "COMPLETED"],
      ["PAT", "PAT-2026-001", "01/02/2026", "01/02/2027", "Office", "Internal", "John Smith", "COMPLETED"],
    ],
  },

  // =========================================================================
  // Calendar
  // =========================================================================
  calendar: {
    type: "calendar",
    name: "Calendar Import Template",
    headers: [
      { label: "Title", required: true },
      { label: "Date", required: true },
      { label: "End Date", required: false },
      { label: "Start Time", required: false },
      { label: "Duration (minutes)", required: false },
      { label: "Location", required: false },
      { label: "Status", required: false },
      { label: "Notes", required: false },
    ],
    exampleRows: [
      ["Site survey - Acme", "15/01/2026", "", "09:00", "120", "123 Main St", "COMPLETED", "Roof inspection"],
      ["Quote follow-up - Smith", "20/01/2026", "", "14:00", "60", "Phone call", "SCHEDULED", ""],
      ["Material delivery - Johnson", "01/02/2026", "", "10:00", "30", "78 Pine Rd", "SCHEDULED", "Loft conversion materials"],
    ],
  },

  // =========================================================================
  // Purchase Orders
  // =========================================================================
  "purchase-orders": {
    type: "purchase-orders",
    name: "Purchase Order Import Template",
    headers: [
      { label: "PO Number", required: true },
      { label: "Supplier Name", required: true },
      { label: "Status", required: false },
      { label: "Order Date", required: false },
      { label: "Required Date", required: false },
      { label: "Total (£)", required: false },
      { label: "Notes", required: false },
    ],
    exampleRows: [
      ["PO-0001", "Screwfix", "Received", "10/01/2026", "15/01/2026", "1250.00", "Roofing materials for QT-0001"],
      ["PO-0002", "Travis Perkins", "Sent", "15/01/2026", "20/01/2026", "3500.00", "Bathroom materials for QT-0002"],
    ],
  },
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

// Full-depth invoice template (not in the registry — used when depth=full)
const invoicesFullTemplate: CsvTemplate = {
  type: "invoices",
  name: "Invoice Import Template (Full Depth)",
  headers: [
    { label: "Client Name", required: true },
    { label: "Invoice Number", required: true },
    { label: "Issue Date", required: true },
    { label: "Due Date", required: true },
    { label: "Status", required: true },
    { label: "Line Description", required: true },
    { label: "Qty", required: true },
    { label: "Unit Cost (£)", required: true },
    { label: "VAT Rate (%)", required: false },
    { label: "Amount Paid (£)", required: false },
  ],
  exampleRows: [
    ["Acme Roofing", "INV-0001", "15/01/2026", "14/02/2026", "Paid", "Roof repair", "1", "800.00", "20", "1250.00"],
    ["Acme Roofing", "INV-0001", "15/01/2026", "14/02/2026", "Paid", "Materials", "1", "250.00", "20", "1250.00"],
    ["Smith Construction", "INV-0002", "20/01/2026", "19/02/2026", "Unpaid", "Bathroom refit", "3", "900.00", "20", "0.00"],
  ],
};

/**
 * Get the template for a specific import type.
 * For invoices, pass depth="full" to get the full-depth template.
 */
export function getTemplate(type: ImportType, depth?: string): CsvTemplate | undefined {
  if (type === "invoices" && depth === "full") return invoicesFullTemplate;
  return templates[type];
}

/**
 * Get all templates (for the hub page).
 */
export function getAllTemplates(): CsvTemplate[] {
  return Object.values(templates);
}

/**
 * Get the header labels for a template (for CSV generation).
 */
export function getTemplateHeaders(type: ImportType): string[] {
  const template = templates[type];
  if (!template) return [];
  return template.headers.map((h) => h.label);
}

/**
 * Get the required field names (for validation).
 */
export function getRequiredFields(type: ImportType): string[] {
  const template = templates[type];
  if (!template) return [];
  return template.headers.filter((h) => h.required).map((h) => h.label);
}

/**
 * Generate a CSV template string for download.
 *
 * Adds an asterisk (*) to required column headers for visual indication.
 */
export function generateTemplateCsv(type: ImportType): string {
  const template = templates[type];
  if (!template) return "";

  const headers = template.headers.map((h) =>
    h.required ? `${h.label}*` : h.label,
  );

  const lines = [headers.map(csvEscape).join(",")];
  for (const row of template.exampleRows) {
    lines.push(row.map(csvEscape).join(","));
  }

  return lines.join("\r\n");
}

/**
 * Build a synonym map for a given import type.
 * This maps field names to arrays of common header synonyms.
 * Used by the header mapper for auto-detection.
 */
export function getSynonymMap(type: ImportType): Record<string, string[]> {
  const template = templates[type];
  if (!template) return {};

  const synonymMap: Record<string, string[]> = {};

  for (const header of template.headers) {
    const field = header.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_+$/, "");
    synonymMap[field] = [header.label.toLowerCase()];
  }

  // Add common synonyms per type
  switch (type) {
    case "clients":
      synonymMap.name = [...(synonymMap.name ?? []), "client", "customer", "contact", "full name", "client name", "customer name"];
      synonymMap.company_name = [...(synonymMap.company_name ?? []), "company", "organisation", "organization", "business", "firm"];
      synonymMap.email = [...(synonymMap.email ?? []), "email address", "e-mail", "mail"];
      synonymMap.phone = [...(synonymMap.phone ?? []), "telephone", "tel", "landline", "contact number"];
      synonymMap.mobile = [...(synonymMap.mobile ?? []), "cell", "whatsapp", "mobile number"];
      break;

    case "invoices":
      synonymMap.client_name = [...(synonymMap.client_name ?? []), "client", "customer", "customer name", "bill to"];
      synonymMap.invoice_number = [...(synonymMap.invoice_number ?? []), "invoice no", "inv number", "inv no", "reference"];
      synonymMap.issue_date = [...(synonymMap.issue_date ?? []), "date", "invoice date", "created"];
      synonymMap.due_date = [...(synonymMap.due_date ?? []), "payment due", "due"];
      synonymMap.status = [...(synonymMap.status ?? []), "invoice status", "state"];
      break;

    case "quotes":
      synonymMap.client_name = [...(synonymMap.client_name ?? []), "client", "customer", "customer name"];
      synonymMap.quote_number = [...(synonymMap.quote_number ?? []), "quote no", "quotation number", "reference"];
      synonymMap.title = [...(synonymMap.title ?? []), "job", "description", "subject", "job title"];
      break;

    case "suppliers":
      synonymMap.name = [...(synonymMap.name ?? []), "supplier", "vendor", "company", "trader"];
      synonymMap.contact_name = [...(synonymMap.contact_name ?? []), "contact", "person", "rep"];
      break;

    case "mileage":
      synonymMap.date = [...(synonymMap.date ?? []), "journey date", "travel date"];
      synonymMap.from = [...(synonymMap.from ?? []), "from address", "departure", "start", "origin"];
      synonymMap.to = [...(synonymMap.to ?? []), "to address", "destination", "end"];
      synonymMap.purpose = [...(synonymMap.purpose ?? []), "reason", "journey purpose", "why"];
      synonymMap.distance_miles = [...(synonymMap.distance_miles ?? []), "distance", "miles", "distance (miles)"];
      break;

    case "expenses":
      synonymMap.date = [...(synonymMap.date ?? []), "expense date", "transaction date"];
      synonymMap.description = [...(synonymMap.description ?? []), "desc", "detail", "narrative"];
      synonymMap.amount = [...(synonymMap.amount ?? []), "cost", "value", "total", "price"];
      synonymMap.vat_rate = [...(synonymMap.vat_rate ?? []), "vat", "vat %", "vat percent", "vatrate"];
      break;
  }

  return synonymMap;
}
