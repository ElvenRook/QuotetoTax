import "server-only";

import { db } from "@/server/db";
import { getValidAccessToken } from "@/server/oauth";
import { getIntegrationConfig } from "@/server/integrations";
import { log } from "@/lib/log";

// ---------------------------------------------------------------------------
// QuickBooks API client — direct REST with OData queries
// ---------------------------------------------------------------------------

const QB_SANDBOX_BASE = "https://sandbox-quickbooks.api.intuit.com/v3/company";
const QB_PROD_BASE = "https://quickbooks.api.intuit.com/v3/company";

/**
 * Pinned QBO minor version. Intuit deprecates old minor versions over time;
 * bump deliberately and re-run the push/import test suites when doing so.
 */
export const QB_MINOR_VERSION = "75";

/**
 * Resolve the QBO API base URL for a business.
 * Precedence: per-connection IntegrationConfig.environment (settings UI) →
 * process env QUICKBOOKS_ENVIRONMENT → sandbox (safe default).
 */
export async function getQbApiBase(businessId: string): Promise<string> {
  let environment = process.env.QUICKBOOKS_ENVIRONMENT;
  try {
    const config = await getIntegrationConfig(businessId, "quickbooks");
    if (config?.environment) environment = config.environment;
  } catch {
    // IntegrationConfig read failed — fall back to process env.
  }
  return environment === "production" ? QB_PROD_BASE : QB_SANDBOX_BASE;
}

export class QuickBooksClient {
  private businessId: string;
  private realmId: string;

  constructor(businessId: string, realmId: string) {
    this.businessId = businessId;
    this.realmId = realmId;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    params?: Record<string, string>,
    body?: unknown,
  ): Promise<T> {
    const token = await getValidAccessToken(this.businessId, "quickbooks");
    const base = await getQbApiBase(this.businessId);

    const url = new URL(`${base}/${this.realmId}/${path}`);
    url.searchParams.set("minorversion", QB_MINOR_VERSION);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    const response = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (response.status === 429) {
      const retryAfter = parseInt(response.headers.get("Retry-After") ?? "60", 10);
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
      return this.request<T>(method, path, params, body);
    }

    if (!response.ok) {
      const error = await response.text();
      const err = new Error(`QuickBooks API error ${response.status}: ${error}`) as Error & {
        status?: number;
        body?: string;
      };
      err.status = response.status;
      err.body = error.slice(0, 500);
      throw err;
    }

    return response.json() as Promise<T>;
  }

  async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    return this.request<T>("GET", path, params);
  }

  /**
   * POST to a QBO entity endpoint. Use params `{ operation: "update" }` to
   * update an existing entity by including its `Id` + `SyncToken` in the body.
   */
  async post<T>(path: string, body: unknown, params?: Record<string, string>): Promise<T> {
    return this.request<T>("POST", path, params, body);
  }
}

// ---------------------------------------------------------------------------
// QuickBooks API response types
// ---------------------------------------------------------------------------

interface QBCustomer {
  Id: string;
  Name: string;
  GivenName?: string;
  FamilyName?: string;
  CompanyName?: string;
  BillAddr?: {
    Line1?: string;
    Line2?: string;
    City?: string;
    CountrySubDivisionCode?: string;
    PostalCode?: string;
  };
  PrimaryEmailAddr?: { Address: string };
  PrimaryPhone?: { FreeFormNumber: string };
  Mobile?: { FreeFormNumber: string };
  WebAddr?: { URI: string };
  Taxable?: boolean;
  Balance?: number;
  BalanceWithJobs?: number;
  Active?: boolean;
}

interface QBInvoice {
  Id: string;
  DocNumber: string;
  TxnDate: string;
  DueDate: string;
  CustomerRef: { name: string };
  Line: Array<{
    Description: string;
    DetailType: string;
    Amount: number;
    SalesItemLineDetail?: {
      Qty: number;
      UnitPrice: number;
    };
  }>;
  TotalAmt: number;
  Balance: number;
  TxnTaxDetail?: { TotalTax: number };
  Paid: boolean;
  EmailStatus?: string;
}

interface QBBill {
  Id: string;
  TxnDate: string;
  DueDate: string;
  VendorRef: { name: string };
  Line: Array<{
    Description: string;
    DetailType: string;
    Amount: number;
  }>;
  TotalAmt: number;
  Balance: number;
  Paid: boolean;
}

// ---------------------------------------------------------------------------
// Data fetching — QuickBooks OData with max results
// ---------------------------------------------------------------------------

async function fetchAllPages<T>(
  client: QuickBooksClient,
  entity: string,
  query?: string,
): Promise<T[]> {
  const allItems: T[] = [];
  let startPosition = 1;
  const maxResults = 1000;
  const maxPages = 50;

  while (startPosition <= maxPages * maxResults) {
    const qParts = [
      query || "",
      `STARTPOSITION ${startPosition}`,
      `MAXRESULTS ${maxResults}`,
    ].filter(Boolean);
    const q = qParts.join(" ");

    const response = await client.get<{
      QueryResponse: Record<string, unknown> & {
        totalCount?: number;
      };
    }>(`${entity}`, { query: q });

    const key = entity.charAt(0).toLowerCase() + entity.slice(1) + "s";
    const items = response.QueryResponse[key] as T[] | undefined;
    if (!items || items.length === 0) break;

    allItems.push(...items);

    // QuickBooks returns totalCount to signal "more pages exist"
    if (response.QueryResponse.totalCount && allItems.length < response.QueryResponse.totalCount) {
      startPosition += maxResults;
    } else {
      break;
    }
  }

  return allItems;
}

// ---------------------------------------------------------------------------
// QuickBooks data import
// ---------------------------------------------------------------------------

export interface QuickBooksImportResult {
  contacts: { imported: number; skipped: number };
  invoices: { imported: number; skipped: number };
  bills: { imported: number; skipped: number };
  errors: Array<{ entity: string; id: string; error: string }>;
}

/**
 * Import all data from QuickBooks Online for a business.
 */
export async function importFromQuickBooks(
  businessId: string,
  orgId: string,
  userId: string,
): Promise<QuickBooksImportResult> {
  const connection = await db.oAuthConnection.findUnique({
    where: { businessId_provider: { businessId, provider: "quickbooks" } },
    select: { providerUserId: true },
  });
  if (!connection) {
    throw new Error("No QuickBooks connection found");
  }

  const client = new QuickBooksClient(businessId, connection.providerUserId);
  const errors: QuickBooksImportResult["errors"] = [];

  const result: QuickBooksImportResult = {
    contacts: { imported: 0, skipped: 0 },
    invoices: { imported: 0, skipped: 0 },
    bills: { imported: 0, skipped: 0 },
    errors: [],
  };

  // 1. Fetch customers (map to clients)
  let customers: QBCustomer[];
  try {
    customers = await fetchAllPages<QBCustomer>(client, "query", "SELECT * FROM Customer");
  } catch (e) {
    errors.push({ entity: "customers", id: "", error: String(e) });
    customers = [];
  }

  const contactMap = new Map<string, string>(); // QBCustomer.Name → local clientId

  for (const cust of customers) {
    try {
      const existing = await db.client.findFirst({
        where: { businessId, deletedAt: null, name: cust.Name },
      });
      if (existing) {
        contactMap.set(cust.Name, existing.id);
        result.contacts.skipped++;
        continue;
      }

      const client_ = await db.client.create({
        data: {
          businessId,
          organizationId: orgId,
          name: cust.Name,
          email: cust.PrimaryEmailAddr?.Address ? cust.PrimaryEmailAddr.Address.trim().toLowerCase() : null,
          phone: cust.PrimaryPhone?.FreeFormNumber || null,
          mobile: cust.Mobile?.FreeFormNumber || null,
          website: cust.WebAddr?.URI || null,
          addressLine1: cust.BillAddr?.Line1 || null,
          addressLine2: cust.BillAddr?.Line2 || null,
          city: cust.BillAddr?.City || null,
          county: cust.BillAddr?.CountrySubDivisionCode || null,
          postcode: cust.BillAddr?.PostalCode || null,
        },
      });
      contactMap.set(cust.Name, client_.id);
      result.contacts.imported++;
    } catch (e) {
      errors.push({ entity: "customer", id: cust.Id, error: String(e) });
    }
  }

  // 2. Fetch invoices
  let invoices: QBInvoice[];
  try {
    invoices = await fetchAllPages<QBInvoice>(client, "query", "SELECT * FROM Invoice");
  } catch (e) {
    errors.push({ entity: "invoices", id: "", error: String(e) });
    invoices = [];
  }

  for (const inv of invoices) {
    try {
      const existing = await db.invoice.findFirst({
        where: { businessId, invoiceNumber: inv.DocNumber },
      });
      if (existing) {
        result.invoices.skipped++;
        continue;
      }

      const clientId = contactMap.get(inv.CustomerRef?.name) ?? null;
      const totalPence = Math.round(inv.TotalAmt * 100);

      await db.invoice.create({
        data: {
          businessId,
          organizationId: orgId,
          clientId,
          invoiceNumber: inv.DocNumber,
          title: inv.CustomerRef?.name || `Invoice ${inv.DocNumber}`,
          status: inv.Paid ? "ISSUED" : "SENT",
          type: "INVOICE",
          vatRateBp: 2000,
          isCisReverseCharge: false,
          paymentTerms: "",
          paymentDueDays: 30,
          issuedAt: new Date(inv.TxnDate),
          dueAt: new Date(inv.DueDate),
          paidAt: inv.Paid ? new Date(inv.TxnDate) : null,
          netSubtotalPence: BigInt(Math.round(totalPence / 1.2)),
          vatAmountPence: BigInt(totalPence - Math.round(totalPence / 1.2)),
          grandTotalPence: BigInt(totalPence),
          isComputed: false,
          createdById: userId,
        },
      });

      // Create line items
      const qbItems = inv.Line.filter((l) => l.DetailType === "SalesItemLineDetail" && l.SalesItemLineDetail);
      if (qbItems.length > 0) {
        const created = await db.invoice.findFirst({
          where: { businessId, invoiceNumber: inv.DocNumber },
          select: { id: true },
        });
        if (created) {
          await db.invoiceLineItem.createMany({
            data: qbItems.map((li, idx) => ({
              invoiceId: created.id,
              description: li.Description || "",
              quantity: li.SalesItemLineDetail!.Qty ?? 1,
              unit: "",
              unitCostPence: BigInt(Math.round((li.SalesItemLineDetail!.UnitPrice ?? 0) * 100)),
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
      errors.push({ entity: "invoice", id: inv.Id, error: String(e) });
    }
  }

  // 3. Fetch bills (map to purchase orders)
  let bills: QBBill[];
  try {
    bills = await fetchAllPages<QBBill>(client, "query", "SELECT * FROM Bill");
  } catch (e) {
    errors.push({ entity: "bills", id: "", error: String(e) });
    bills = [];
  }

  for (const bill of bills) {
    try {
      const poNumber = `QB-${bill.Id}`;
      const existing = await db.purchaseOrder.findFirst({
        where: { businessId, poNumber },
      });
      if (existing) {
        result.bills.skipped++;
        continue;
      }

      const totalPence = Math.round(bill.TotalAmt * 100);

      await db.purchaseOrder.create({
        data: {
          businessId,
          organizationId: orgId,
          poNumber,
          status: bill.Paid ? "BILLED" : "RECEIVED",
          requiredDate: new Date(bill.DueDate),
          expectedDate: new Date(bill.TxnDate),
          subtotalPence: BigInt(totalPence),
          totalPence: BigInt(totalPence),
          notes: `Imported from QuickBooks (${bill.VendorRef?.name || "Unknown vendor"})`,
        },
      });

      result.bills.imported++;
    } catch (e) {
      errors.push({ entity: "bill", id: bill.Id, error: String(e) });
    }
  }

  log("info", "quickbooks.import_complete", {
    businessId,
    contacts: result.contacts,
    invoices: result.invoices,
    bills: result.bills,
    errorCount: errors.length,
  });

  result.errors = errors;
  return result;
}
