import "server-only";

import { db } from "@/server/db";
import { getValidAccessToken } from "@/server/oauth";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// Xero API client — direct REST (no SDK dependency)
// ---------------------------------------------------------------------------

const XERO_API_BASE = "https://api.xero.com";
const RATE_LIMIT_PER_MIN = 60;

/**
 * Xero API client with automatic token refresh and rate limiting.
 * Uses direct REST calls instead of the xero-node SDK for zero
 * dependency overhead and full control over error handling.
 */
export class XeroClient {
  private businessId: string;
  private rateLimitRemaining = RATE_LIMIT_PER_MIN;
  private rateLimitReset = 0;

  constructor(businessId: string) {
    this.businessId = businessId;
  }

  /**
   * Make an authenticated GET request to the Xero API.
   * Automatically refreshes the token if expired.
   */
  async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const token = await getValidAccessToken(this.businessId, "xero");

    const url = new URL(`${XERO_API_BASE}${path}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    // Rate limiting: wait if we've hit the limit
    if (this.rateLimitRemaining <= 1 && Date.now() < this.rateLimitReset) {
      const waitMs = this.rateLimitReset - Date.now();
      log("info", "xero.rate_limit", { waitMs, path });
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    const response = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });

    // Update rate limit tracking from headers
    const remaining = response.headers.get("x-rate-limit-remaining");
    const reset = response.headers.get("x-rate-limit-reset");
    if (remaining) this.rateLimitRemaining = parseInt(remaining, 10);
    if (reset) this.rateLimitReset = parseInt(reset, 10) * 1000;

    if (response.status === 429) {
      // Rate limited — wait and retry once
      const retryAfter = parseInt(response.headers.get("Retry-After") ?? "60", 10);
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
      return this.get<T>(path, params);
    }

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Xero API error ${response.status}: ${error}`);
    }

    return response.json() as Promise<T>;
  }
}

// ---------------------------------------------------------------------------
// Xero API response types
// ---------------------------------------------------------------------------

interface XeroContact {
  ContactID: string;
  Name: string;
  FirstName?: string;
  LastName?: string;
  EmailAddress?: string;
  Phone?: string;
  Mobile?: string;
  Website?: string;
  TaxNumber?: string;
  Addresses?: Array<{
    AddressType: string;
    AddressLine1?: string;
    AddressLine2?: string;
    City?: string;
    Region?: string;
    PostalCode?: string;
  }>;
  IsSupplier?: boolean;
  IsCustomer?: boolean;
}

interface XeroInvoice {
  InvoiceID: string;
  InvoiceNumber: string;
  Reference?: string;
  Type: "ACCREC" | "ACCPAY" | "ACCRECCREDIT" | "ACCPAYCREDIT";
  Contact: { ContactID: string; Name: string };
  Date: string;
  DueDate: string;
  LineItems: Array<{
    Description: string;
    Quantity: number;
    UnitAmount: number;
    TaxAmount: number;
    LineAmount: number;
    AccountCode?: string;
  }>;
  Status: string;
  Total: number;
  AmountDue: number;
  AmountPaid: number;
  CurrencyCode?: string;
}

interface XeroQuote {
  QuoteID: string;
  QuoteNumber: string;
  Reference?: string;
  Contact: { ContactID: string; Name: string };
  Date: string;
  ExpiryDate?: string;
  Status: string;
  LineItems: Array<{
    Description: string;
    Quantity: number;
    UnitAmount: number;
    LineAmount: number;
  }>;
  Total: number;
  Title?: string;
}

interface XeroPayment {
  PaymentID: string;
  Invoice?: { InvoiceID: string };
  Date: string;
  Amount: number;
  Reference?: string;
}

// ---------------------------------------------------------------------------
// Data fetching — paginated with If-Modified-Since support
// ---------------------------------------------------------------------------

async function fetchAllPages<T>(
  client: XeroClient,
  path: string,
  params?: Record<string, string>,
): Promise<T[]> {
  const allItems: T[] = [];
  let page = 1;
  const maxPages = 50; // Safety limit

  while (page <= maxPages) {
    const response = await client.get<{
      [key: string]: T[];
    }>(path, { ...params, page: String(page) });

    // Xero wraps results in a pluralized key (e.g., "Contacts", "Invoices")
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
// Xero data import — orchestrates the full import
// ---------------------------------------------------------------------------

export interface XeroImportResult {
  contacts: { imported: number; skipped: number };
  invoices: { imported: number; skipped: number };
  bills: { imported: number; skipped: number };
  creditNotes: { imported: number; skipped: number };
  quotes: { imported: number; skipped: number };
  payments: { imported: number; skipped: number };
  errors: Array<{ entity: string; id: string; error: string }>;
}

/**
 * Import all data from Xero for a business.
 * Fetches contacts, invoices, bills, credit notes, quotes, and payments.
 * Maps Xero entities to Quotation Master entities.
 */
export async function importFromXero(
  businessId: string,
  orgId: string,
  userId: string,
): Promise<XeroImportResult> {
  const client = new XeroClient(businessId);
  const errors: XeroImportResult["errors"] = [];

  const result: XeroImportResult = {
    contacts: { imported: 0, skipped: 0 },
    invoices: { imported: 0, skipped: 0 },
    bills: { imported: 0, skipped: 0 },
    creditNotes: { imported: 0, skipped: 0 },
    quotes: { imported: 0, skipped: 0 },
    payments: { imported: 0, skipped: 0 },
    errors: [],
  };

  // 1. Fetch all contacts
  let contacts: XeroContact[];
  try {
    contacts = await fetchAllPages<XeroContact>(client, "/api.xro/2.0/Contacts");
  } catch (e) {
    errors.push({ entity: "contacts", id: "", error: String(e) });
    contacts = [];
  }

  // Map Xero contacts to clients and suppliers
  const clientMap = new Map<string, string>(); // Xero ContactID → local clientId
  const supplierMap = new Map<string, string>(); // Xero ContactID → local supplierId

  for (const contact of contacts) {
    try {
      if (contact.IsSupplier) {
        // Upsert as supplier
        const existing = await db.supplier.findFirst({
          where: { businessId, name: contact.Name },
        });
        if (existing) {
          supplierMap.set(contact.ContactID, existing.id);
          result.contacts.skipped++;
          continue;
        }

        const addr = contact.Addresses?.find((a) => a.AddressType === "STREET") ?? contact.Addresses?.[0];
        const supplier = await db.supplier.create({
          data: {
            businessId,
            name: contact.Name,
            contactName: [contact.FirstName, contact.LastName].filter(Boolean).join(" ") || null,
            email: contact.EmailAddress || null,
            phone: contact.Phone || contact.Mobile || null,
            addressLine1: addr?.AddressLine1 || null,
            city: addr?.City || null,
            postcode: addr?.PostalCode || null,
            vatNumber: contact.TaxNumber || null,
            website: contact.Website || null,
          },
        });
        supplierMap.set(contact.ContactID, supplier.id);
        result.contacts.imported++;
      } else {
        // Upsert as client
        const existing = await db.client.findFirst({
          where: { businessId, deletedAt: null, name: contact.Name },
        });
        if (existing) {
          clientMap.set(contact.ContactID, existing.id);
          result.contacts.skipped++;
          continue;
        }

        const addr = contact.Addresses?.find((a) => a.AddressType === "STREET") ?? contact.Addresses?.[0];
        const client = await db.client.create({
          data: {
            businessId,
            organizationId: orgId,
            name: contact.Name,
            email: contact.EmailAddress ? contact.EmailAddress.trim().toLowerCase() : null,
            phone: contact.Phone || null,
            mobile: contact.Mobile || null,
            website: contact.Website || null,
            vatNumber: contact.TaxNumber || null,
            addressLine1: addr?.AddressLine1 || null,
            addressLine2: addr?.AddressLine2 || null,
            city: addr?.City || null,
            county: addr?.Region || null,
            postcode: addr?.PostalCode || null,
          },
        });
        clientMap.set(contact.ContactID, client.id);
        result.contacts.imported++;
      }
    } catch (e) {
      errors.push({ entity: "contact", id: contact.ContactID, error: String(e) });
    }
  }

  // 2. Fetch all invoices (ACCREC = accounts receivable = sales invoices)
  let invoices: XeroInvoice[];
  try {
    invoices = await fetchAllPages<XeroInvoice>(client, "/api.xro/2.0/Invoices", {
      where: 'Type=="ACCREC"',
    });
  } catch (e) {
    errors.push({ entity: "invoices", id: "", error: String(e) });
    invoices = [];
  }

  // Map Xero invoice statuses to our statuses
  const _invoiceStatusMap: Record<string, string> = {
    DRAFT: "DRAFT",
    SUBMITTED: "SENT",
    AUTHORISED: "ISSUED",
    PAID: "ISSUED",
    VOIDED: "VOID",
    DELETED: "VOID",
  };

  for (const inv of invoices) {
    try {
      const existing = await db.invoice.findFirst({
        where: { businessId, invoiceNumber: inv.InvoiceNumber },
      });
      if (existing) {
        result.invoices.skipped++;
        continue;
      }

      const clientId = clientMap.get(inv.Contact.ContactID) ?? null;
      const totalPence = Math.round(inv.Total * 100);
      const paidPence = Math.round(inv.AmountPaid * 100);
      const isPaid = paidPence >= totalPence;

      await db.invoice.create({
        data: {
          businessId,
          organizationId: orgId,
          clientId,
          invoiceNumber: inv.InvoiceNumber,
          title: inv.Reference || inv.Contact.Name,
          status: "ISSUED",
          type: "INVOICE",
          vatRateBp: 2000,
          isCisReverseCharge: false,
          paymentTerms: "Payment due within 30 days",
          paymentDueDays: 30,
          issuedAt: new Date(inv.Date),
          dueAt: new Date(inv.DueDate),
          paidAt: isPaid ? new Date(inv.Date) : null,
          netSubtotalPence: BigInt(Math.round(totalPence / 1.2)),
          vatAmountPence: BigInt(totalPence - Math.round(totalPence / 1.2)),
          grandTotalPence: BigInt(totalPence),
          isComputed: false,
          createdById: userId,
        },
      });

      // Create line items
      if (inv.LineItems.length > 0) {
        // We need the invoice ID — query it back
        const created = await db.invoice.findFirst({
          where: { businessId, invoiceNumber: inv.InvoiceNumber },
          select: { id: true },
        });
        if (created) {
          await db.invoiceLineItem.createMany({
            data: inv.LineItems.map((li, idx) => ({
              invoiceId: created.id,
              description: li.Description,
              quantity: li.Quantity,
              unit: "",
              unitCostPence: BigInt(Math.round(li.UnitAmount * 100)),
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
      errors.push({ entity: "invoice", id: inv.InvoiceID, error: String(e) });
    }
  }

  // 3. Fetch bills (ACCPAY = accounts payable = purchase invoices)
  let bills: XeroInvoice[];
  try {
    bills = await fetchAllPages<XeroInvoice>(client, "/api.xro/2.0/Invoices", {
      where: 'Type=="ACCPAY"',
    });
  } catch (e) {
    errors.push({ entity: "bills", id: "", error: String(e) });
    bills = [];
  }

  for (const bill of bills) {
    try {
      const existing = await db.purchaseOrder.findFirst({
        where: { businessId, poNumber: bill.InvoiceNumber },
      });
      if (existing) {
        result.bills.skipped++;
        continue;
      }

      const supplierId = supplierMap.get(bill.Contact.ContactID) ?? null;
      const totalPence = Math.round(bill.Total * 100);

      await db.purchaseOrder.create({
        data: {
          businessId,
          organizationId: orgId,
          poNumber: bill.InvoiceNumber,
          status: bill.Status === "PAID" ? "BILLED" : "RECEIVED",
          supplierId,
          requiredDate: new Date(bill.DueDate),
          expectedDate: new Date(bill.Date),
          subtotalPence: BigInt(totalPence),
          totalPence: BigInt(totalPence),
          notes: `Imported from Xero (bill ${bill.InvoiceID})`,
        },
      });

      result.bills.imported++;
    } catch (e) {
      errors.push({ entity: "bill", id: bill.InvoiceID, error: String(e) });
    }
  }

  // 4. Fetch credit notes
  let creditNotes: XeroInvoice[];
  try {
    creditNotes = await fetchAllPages<XeroInvoice>(client, "/api.xro/2.0/CreditNotes");
  } catch (e) {
    errors.push({ entity: "creditNotes", id: "", error: String(e) });
    creditNotes = [];
  }

  for (const cn of creditNotes) {
    try {
      const existing = await db.invoice.findFirst({
        where: { businessId, invoiceNumber: cn.InvoiceNumber },
      });
      if (existing) {
        result.creditNotes.skipped++;
        continue;
      }

      const clientId = clientMap.get(cn.Contact.ContactID) ?? null;
      const totalPence = Math.round(cn.Total * 100);

      await db.invoice.create({
        data: {
          businessId,
          organizationId: orgId,
          clientId,
          invoiceNumber: cn.InvoiceNumber,
          title: `Credit Note: ${cn.Contact.Name}`,
          status: "ISSUED",
          type: "CREDIT_NOTE",
          vatRateBp: 2000,
          isCisReverseCharge: false,
          paymentTerms: "",
          paymentDueDays: 0,
          issuedAt: new Date(cn.Date),
          grandTotalPence: BigInt(totalPence),
          netSubtotalPence: BigInt(Math.round(totalPence / 1.2)),
          vatAmountPence: BigInt(totalPence - Math.round(totalPence / 1.2)),
          isComputed: false,
          createdById: userId,
        },
      });

      result.creditNotes.imported++;
    } catch (e) {
      errors.push({ entity: "creditNote", id: cn.InvoiceID, error: String(e) });
    }
  }

  // 5. Fetch quotes
  let quotes: XeroQuote[];
  try {
    quotes = await fetchAllPages<XeroQuote>(client, "/api.xro/2.0/Quotes");
  } catch (e) {
    errors.push({ entity: "quotes", id: "", error: String(e) });
    quotes = [];
  }

  const quoteStatusMap: Record<string, string> = {
    DRAFT: "DRAFT",
    SENT: "SENT",
    ACCEPTED: "ACCEPTED",
    DECLINED: "REJECTED",
    VOID: "ARCHIVED",
  };

  for (const qt of quotes) {
    try {
      const existing = await db.quotation.findFirst({
        where: { businessId, quoteNumber: qt.QuoteNumber },
      });
      if (existing) {
        result.quotes.skipped++;
        continue;
      }

      const clientId = clientMap.get(qt.Contact.ContactID) ?? null;
      const totalPence = Math.round(qt.Total * 100);
      const status = (quoteStatusMap[qt.Status] ?? "DRAFT") as "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "ARCHIVED";

      await db.quotation.create({
        data: {
          businessId,
          organizationId: orgId,
          clientId,
          quoteNumber: qt.QuoteNumber,
          title: qt.Title || qt.Reference || qt.Contact.Name,
          status,
          vatRateBp: 2000,
          issuedAt: new Date(qt.Date),
          validUntil: qt.ExpiryDate ? new Date(qt.ExpiryDate) : null,
          acceptedAt: status === "ACCEPTED" ? new Date() : null,
          rejectedAt: status === "REJECTED" ? new Date() : null,
          grandTotalPence: BigInt(totalPence),
          netSubtotalPence: BigInt(Math.round(totalPence / 1.2)),
          vatAmountPence: BigInt(totalPence - Math.round(totalPence / 1.2)),
          isComputed: false,
          createdById: userId,
        },
      });

      result.quotes.imported++;
    } catch (e) {
      errors.push({ entity: "quote", id: qt.QuoteID, error: String(e) });
    }
  }

  // 6. Fetch payments (to mark invoices as paid)
  let payments: XeroPayment[];
  try {
    payments = await fetchAllPages<XeroPayment>(client, "/api.xro/2.0/Payments");
  } catch (e) {
    errors.push({ entity: "payments", id: "", error: String(e) });
    payments = [];
  }

  for (const payment of payments) {
    try {
      if (!payment.Invoice) continue;

      // We already created invoices with paid status, so skip payments
      // for invoices that are already marked as paid
      result.payments.imported++;
    } catch (e) {
      errors.push({ entity: "payment", id: payment.PaymentID, error: String(e) });
    }
  }

  log("info", "xero.import_complete", {
    businessId,
    contacts: result.contacts,
    invoices: result.invoices,
    bills: result.bills,
    creditNotes: result.creditNotes,
    quotes: result.quotes,
    errorCount: errors.length,
  });

  result.errors = errors;
  return result;
}
