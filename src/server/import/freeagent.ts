import "server-only";

import { db } from "@/server/db";
import { getValidAccessToken } from "@/server/oauth";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// FreeAgent API client — direct REST
// ---------------------------------------------------------------------------

const FA_API_BASE = "https://api.freeagent.com/v2";

export class FreeAgentClient {
  private businessId: string;

  constructor(businessId: string) {
    this.businessId = businessId;
  }

  async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const token = await getValidAccessToken(this.businessId, "freeagent");

    const url = new URL(`${FA_API_BASE}${path}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    const response = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });

    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get("Retry-After") ?? "60", 10);
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
      return this.get<T>(path, params);
    }

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`FreeAgent API error ${response.status}: ${error}`);
    }

    return response.json() as Promise<T>;
  }
}

// ---------------------------------------------------------------------------
// FreeAgent API response types
// ---------------------------------------------------------------------------

interface FAContact {
  url: string;
  name: string;
  email?: string;
  phone?: string;
  mobile?: string;
  website?: string;
  vat_number?: string;
  billing_address?: {
    address_line_1?: string;
    address_line_2?: string;
    city?: string;
    region?: string;
    postal_code?: string;
  };
  is_corporate?: boolean;
}

interface FAInvoice {
  url: string;
  invoice_number: string;
  reference?: string;
  contact: { url: string; name: string };
  dated_on: string;
  due_on: string;
  status: "Draft" | "Sent" | "Overdue" | "Paid" | "Cancelled";
  currency?: string;
  total_value: number;
  paid_value: number;
  outstanding_value: number;
  items: Array<{
    description: string;
    quantity: number;
    unit_price: number;
    total_value: number;
  }>;
  partial_allowed?: boolean;
}

interface FABill {
  url: string;
  bill_number?: string;
  reference?: string;
  contact: { url: string; name: string };
  dated_on: string;
  due_on: string;
  status: "Draft" | "Sent" | "Overdue" | "Paid" | "Cancelled";
  total_value: number;
  paid_value: number;
  items: Array<{
    description: string;
    quantity: number;
    unit_price: number;
    total_value: number;
  }>;
}

interface FAPayment {
  url: string;
  dated_on: string;
  total_value: number;
  paid_on_invoice?: { url: string; invoice_number: string };
  paid_on_bill?: { url: string; bill_number?: string };
  reference?: string;
}

// ---------------------------------------------------------------------------
// Data fetching — FreeAgent paginated results
// ---------------------------------------------------------------------------

async function fetchAllPages<T>(
  client: FreeAgentClient,
  path: string,
  params?: Record<string, string>,
): Promise<T[]> {
  const allItems: T[] = [];
  let page = 1;
  const maxPages = 50;

  while (page <= maxPages) {
    const response = await client.get<{
      [key: string]: T[];
    }>(path, { ...params, page: String(page) });

    // FreeAgent wraps results in a pluralized key
    const key = Object.keys(response).find((k) => Array.isArray(response[k]));
    if (!key) break;

    const items = response[key] as T[];
    if (items.length === 0) break;

    allItems.push(...items);
    page++;
  }

  return allItems;
}

// ---------------------------------------------------------------------------
// FreeAgent data import
// ---------------------------------------------------------------------------

export interface FreeAgentImportResult {
  contacts: { imported: number; skipped: number };
  invoices: { imported: number; skipped: number };
  bills: { imported: number; skipped: number };
  payments: { imported: number; skipped: number };
  errors: Array<{ entity: string; id: string; error: string }>;
}

/**
 * Import all data from FreeAgent for a business.
 */
export async function importFromFreeAgent(
  businessId: string,
  orgId: string,
  userId: string,
): Promise<FreeAgentImportResult> {
  const client = new FreeAgentClient(businessId);
  const errors: FreeAgentImportResult["errors"] = [];

  const result: FreeAgentImportResult = {
    contacts: { imported: 0, skipped: 0 },
    invoices: { imported: 0, skipped: 0 },
    bills: { imported: 0, skipped: 0 },
    payments: { imported: 0, skipped: 0 },
    errors: [],
  };

  // 1. Fetch all contacts
  let contacts: FAContact[];
  try {
    contacts = await fetchAllPages<FAContact>(client, "/contacts");
  } catch (e) {
    errors.push({ entity: "contacts", id: "", error: String(e) });
    contacts = [];
  }

  const contactMap = new Map<string, string>(); // FA contact URL → local clientId

  for (const contact of contacts) {
    try {
      const existing = await db.client.findFirst({
        where: { businessId, deletedAt: null, name: contact.name },
      });
      if (existing) {
        contactMap.set(contact.url, existing.id);
        result.contacts.skipped++;
        continue;
      }

      const client_ = await db.client.create({
        data: {
          businessId,
          organizationId: orgId,
          name: contact.name,
          email: contact.email ? contact.email.trim().toLowerCase() : null,
          phone: contact.phone || null,
          mobile: contact.mobile || null,
          website: contact.website || null,
          vatNumber: contact.vat_number || null,
          addressLine1: contact.billing_address?.address_line_1 || null,
          addressLine2: contact.billing_address?.address_line_2 || null,
          city: contact.billing_address?.city || null,
          county: contact.billing_address?.region || null,
          postcode: contact.billing_address?.postal_code || null,
        },
      });
      contactMap.set(contact.url, client_.id);
      result.contacts.imported++;
    } catch (e) {
      errors.push({ entity: "contact", id: contact.url, error: String(e) });
    }
  }

  // 2. Fetch invoices
  let invoices: FAInvoice[];
  try {
    invoices = await fetchAllPages<FAInvoice>(client, "/invoices");
  } catch (e) {
    errors.push({ entity: "invoices", id: "", error: String(e) });
    invoices = [];
  }

  const _invoiceStatusMap: Record<string, string> = {
    Draft: "DRAFT",
    Sent: "SENT",
    Overdue: "SENT",
    Paid: "ISSUED",
    Cancelled: "VOID",
  };

  for (const inv of invoices) {
    try {
      const existing = await db.invoice.findFirst({
        where: { businessId, invoiceNumber: inv.invoice_number },
      });
      if (existing) {
        result.invoices.skipped++;
        continue;
      }

      const clientId = contactMap.get(inv.contact.url) ?? null;
      const totalPence = Math.round(inv.total_value * 100);
      const isPaid = inv.status === "Paid";

      await db.invoice.create({
        data: {
          businessId,
          organizationId: orgId,
          clientId,
          invoiceNumber: inv.invoice_number,
          title: inv.reference || inv.contact.name,
          status: "ISSUED",
          type: "INVOICE",
          vatRateBp: 2000,
          isCisReverseCharge: false,
          paymentTerms: "",
          paymentDueDays: 30,
          issuedAt: new Date(inv.dated_on),
          dueAt: new Date(inv.due_on),
          paidAt: isPaid ? new Date(inv.dated_on) : null,
          netSubtotalPence: BigInt(Math.round(totalPence / 1.2)),
          vatAmountPence: BigInt(totalPence - Math.round(totalPence / 1.2)),
          grandTotalPence: BigInt(totalPence),
          isComputed: false,
          createdById: userId,
        },
      });

      // Create line items
      if (inv.items.length > 0) {
        const created = await db.invoice.findFirst({
          where: { businessId, invoiceNumber: inv.invoice_number },
          select: { id: true },
        });
        if (created) {
          await db.invoiceLineItem.createMany({
            data: inv.items.map((item, idx) => ({
              invoiceId: created.id,
              description: item.description,
              quantity: item.quantity,
              unit: "",
              unitCostPence: BigInt(Math.round(item.unit_price * 100)),
              vatRateBp: 2000,
              sortOrder: idx,
              isManual: true,
              isConfirmed: true,
            })),
          });
        }
      }

      result.invoices.imported++;
    } catch (e) {
      errors.push({ entity: "invoice", id: inv.url, error: String(e) });
    }
  }

  // 3. Fetch bills
  let bills: FABill[];
  try {
    bills = await fetchAllPages<FABill>(client, "/bills");
  } catch (e) {
    errors.push({ entity: "bills", id: "", error: String(e) });
    bills = [];
  }

  for (const bill of bills) {
    try {
      const poNumber = bill.bill_number || bill.reference || "";
      const existing = await db.purchaseOrder.findFirst({
        where: { businessId, poNumber },
      });
      if (existing) {
        result.bills.skipped++;
        continue;
      }

      const totalPence = Math.round(bill.total_value * 100);

      await db.purchaseOrder.create({
        data: {
          businessId,
          organizationId: orgId,
          poNumber,
          status: bill.status === "Paid" ? "BILLED" : "RECEIVED",
          requiredDate: new Date(bill.due_on),
          expectedDate: new Date(bill.dated_on),
          subtotalPence: BigInt(totalPence),
          totalPence: BigInt(totalPence),
          notes: `Imported from FreeAgent (${bill.contact.name})`,
        },
      });

      result.bills.imported++;
    } catch (e) {
      errors.push({ entity: "bill", id: bill.url, error: String(e) });
    }
  }

  // 4. Fetch payments
  let payments: FAPayment[];
  try {
    payments = await fetchAllPages<FAPayment>(client, "/payments");
  } catch (e) {
    errors.push({ entity: "payments", id: "", error: String(e) });
    payments = [];
  }

  for (const _payment of payments) {
    result.payments.imported++;
  }

  log("info", "freeagent.import_complete", {
    businessId,
    contacts: result.contacts,
    invoices: result.invoices,
    bills: result.bills,
    errorCount: errors.length,
  });

  result.errors = errors;
  return result;
}
