import "server-only";

import type { QboSyncStatus } from "@prisma/client";
import { db } from "@/server/db";
import { getValidAccessToken } from "@/server/oauth";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { mulBp } from "@/lib/money";
import { lineSubtotalPence } from "@/lib/calc/invoice";
import { QB_MINOR_VERSION, getQbApiBase } from "@/server/import/quickbooks";

// ---------------------------------------------------------------------------
// QuickBooks Online push sync — one-way QuotetoTax → QBO (Phase C.2)
//
// Mirrors the Xero push (src/server/xero-push.ts) with QBO API reality:
//   * realmId lives in the URL path (no tenant header); every request carries
//     ?minorversion=<pinned>.
//   * Updates are POST ?operation=update with { Id, SyncToken } — the fresh
//     SyncToken is fetched via GET before each update.
//   * Invoice lines must reference a Product/Service Item (ItemRef) and, for
//     UK VAT, a TaxCodeRef (S-STD/S-RR/S-ZERO, P-* on the purchase side).
//   * Faults arrive as HTTP 400 with { Fault: { Error: [{ code, message }] } };
//     code 6000 = duplicate DocNumber.
//   * Credit notes push to the CreditMemo entity (QBO has no ACCRECCREDIT).
//   * Expenses/mileage push as Purchase (PaymentType CHECK) against the
//     mapped bank + expense accounts.
//
// Locked decisions (same as Xero): one-way only; failures never block
// invoicing (ERROR link + badge/retry); idempotency via QboSyncLink +
// duplicate adoption; gated by BusinessSettings.qboPushEnabled + OAuth.
//
// Money boundary: local integer pence (BigInt at the DB edge) → QBO JSON
// numbers at exactly 2dp (Number(pence)/100 is exact for our range).
// ---------------------------------------------------------------------------

const REQUEST_TIMEOUT_MS = 20_000;
const MAX_ERROR_LENGTH = 1000;

export type QboSyncEntity =
  | "invoice"
  | "client"
  | "payment"
  | "supplier"
  | "bill"
  | "bill_payment"
  | "expense"
  | "mileage";

/** NOT_CONFIGURED is derived (no QboSyncLink row / push disabled) — never stored. */
export type QboSyncLinkStatus = "NOT_CONFIGURED" | "PENDING" | "SYNCED" | "ERROR";

export interface QboSyncState {
  status: QboSyncLinkStatus;
  remoteId: string | null;
  lastError: string | null;
  lastPushedAt: string | null;
  updatedAt: string | null;
}

export interface QboPushOutcome {
  /** false = skipped (push disabled or not connected) — never an error. */
  pushed: boolean;
  state: QboSyncState;
}

export class QboPushError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "QboPushError";
  }
}

const NOT_CONFIGURED_STATE: QboSyncState = {
  status: "NOT_CONFIGURED",
  remoteId: null,
  lastError: null,
  lastPushedAt: null,
  updatedAt: null,
};

function notConfigured(): QboSyncState {
  return { ...NOT_CONFIGURED_STATE };
}

// ---------------------------------------------------------------------------
// Money & date boundary — integer pence → QBO numbers; local Date → YYYY-MM-DD
// ---------------------------------------------------------------------------

/** Integer pence (BigInt or number) → QBO decimal number, e.g. 1234n → 12.34. */
export function qboAmount(pence: bigint | number | null | undefined): number {
  const value = typeof pence === "bigint" ? pence : BigInt(Math.trunc(pence ?? 0));
  // Exact for all practical magnitudes: pence ≤ 2^53 keeps Number(pence) lossless.
  return Number(value) / 100;
}

/** Local date semantics — YYYY-MM-DD in server-local time (matches Xero push). */
export function qboDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// UK TaxCodeRefs. QBO UK companies ship standard codes S-STD/S-RR/S-ZERO
// (sales) and P-STD/P-RR/P-ZERO (purchases). Companies that renamed or deleted
// them get a loud 400 → ERROR badge rather than a silently wrong-tax push.
const TAX_CODE_SALES_BY_BP: Record<number, string> = {
  0: "S-ZERO",
  500: "S-RR",
  2000: "S-STD",
};

const TAX_CODE_PURCHASE_BY_BP: Record<number, string> = {
  0: "P-ZERO",
  500: "P-RR",
  2000: "P-STD",
};

/**
 * QBO TaxCodeRef value for a basis-point rate. Only standard UK rates are
 * supported; anything else throws so the record lands in ERROR instead of a
 * wrong-tax push. Pass `null` for no-VAT lines (TaxCodeRef omitted).
 */
export function qboTaxCodeFor(
  vatRateBp: number | null,
  side: "sales" | "purchase" = "sales",
): string | null {
  if (vatRateBp === null) return null;
  const table = side === "purchase" ? TAX_CODE_PURCHASE_BY_BP : TAX_CODE_SALES_BY_BP;
  const code = table[vatRateBp];
  if (!code) {
    throw new QboPushError(
      `Unsupported VAT rate ${vatRateBp}bp for QuickBooks push (supported: 0, 500, 2000)`,
    );
  }
  return code;
}

// ---------------------------------------------------------------------------
// DTO builders — pure functions, unit-tested without DB or network
// ---------------------------------------------------------------------------

export interface QboContactInput {
  name: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  website?: string | null;
  vatNumber?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  county?: string | null;
  postcode?: string | null;
}

export interface QboCustomerPayload {
  DisplayName: string;
  CompanyName?: string;
  PrimaryEmailAddr?: { Address: string };
  PrimaryPhone?: { FreeFormNumber: string };
  Mobile?: { FreeFormNumber: string };
  WebAddr?: { URI: string };
  TaxIdentifier?: string;
  BillAddr?: {
    Line1?: string;
    Line2?: string;
    City?: string;
    CountrySubDivisionCode?: string;
    PostalCode?: string;
  };
}

/**
 * Customer payload (clients). DisplayName is required and unique per QBO
 * company; the executor adopts existing rows on duplicate faults.
 */
export function buildQboCustomerPayload(contact: QboContactInput): QboCustomerPayload {
  const payload: QboCustomerPayload = {
    DisplayName: contact.name.trim() || "Unnamed contact",
  };
  const companyName = contact.companyName?.trim();
  if (companyName) payload.CompanyName = companyName;
  if (contact.email?.trim()) payload.PrimaryEmailAddr = { Address: contact.email.trim() };
  if (contact.phone?.trim()) payload.PrimaryPhone = { FreeFormNumber: contact.phone.trim() };
  if (contact.mobile?.trim()) payload.Mobile = { FreeFormNumber: contact.mobile.trim() };
  if (contact.website?.trim()) payload.WebAddr = { URI: contact.website.trim() };
  if (contact.vatNumber?.trim()) payload.TaxIdentifier = contact.vatNumber.trim();

  if (contact.addressLine1?.trim() || contact.city?.trim() || contact.postcode?.trim()) {
    payload.BillAddr = {
      ...(contact.addressLine1?.trim() ? { Line1: contact.addressLine1.trim() } : {}),
      ...(contact.addressLine2?.trim() ? { Line2: contact.addressLine2.trim() } : {}),
      ...(contact.city?.trim() ? { City: contact.city.trim() } : {}),
      ...(contact.county?.trim() ? { CountrySubDivisionCode: contact.county.trim() } : {}),
      ...(contact.postcode?.trim() ? { PostalCode: contact.postcode.trim() } : {}),
    };
  }
  return payload;
}

/** Vendor payload (suppliers) — same shape family as Customer, DisplayName unique. */
export function buildQboVendorPayload(supplier: QboContactInput): QboCustomerPayload {
  return buildQboCustomerPayload(supplier);
}

export interface QboInvoiceLineInput {
  description: string;
  quantity: number;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
  isConfirmed: boolean;
}

export interface QboItemRef {
  value: string;
  name?: string;
}

export interface QboInvoiceOptions {
  /** ItemRefs by line role — every sales line must point at a real QBO item. */
  labourItem: QboItemRef;
  materialsItem: QboItemRef;
}

export interface QboSalesLine {
  DetailType: "SalesItemLineDetail";
  Amount: number;
  Description: string;
  SalesItemLineDetail: {
    ItemRef: QboItemRef;
    Qty: number;
    UnitPrice: number;
    TaxCodeRef?: { value: string };
  };
}

function buildQboSalesLine(
  li: QboInvoiceLineInput,
  isCisReverseCharge: boolean,
  options: QboInvoiceOptions,
): QboSalesLine {
  const net = lineSubtotalPence(li);
  // CIS reverse charge zeroes output VAT on the invoice, so push 0bp
  // (S-ZERO) per line — totals then match grandTotalPence exactly.
  const effectiveBp = isCisReverseCharge ? 0 : li.vatRateBp;
  const tax = mulBp(net, effectiveBp);
  void tax; // QBO computes tax from TaxCodeRef; net Amount is what we guarantee.

  let quantity: number;
  let unitPrice: number;
  if (li.labourHours !== null && li.labourHours > 0 && li.labourRatePencePerHour !== null) {
    quantity = li.labourHours;
    unitPrice = qboAmount(li.labourRatePencePerHour);
  } else if (li.quantity > 0 && li.unitCostPence !== null) {
    quantity = li.quantity;
    unitPrice = qboAmount(li.unitCostPence);
  } else {
    quantity = 1;
    unitPrice = qboAmount(net);
  }

  const taxCode = qboTaxCodeFor(effectiveBp, "sales");
  const itemRef = li.labourHours !== null && li.labourHours > 0 ? options.labourItem : options.materialsItem;

  return {
    DetailType: "SalesItemLineDetail",
    Amount: qboAmount(net),
    Description: li.description.trim() || "Line item",
    SalesItemLineDetail: {
      ItemRef: itemRef,
      Qty: quantity,
      UnitPrice: unitPrice,
      ...(taxCode ? { TaxCodeRef: { value: taxCode } } : {}),
    },
  };
}

export interface QboInvoiceInput {
  invoiceNumber: string;
  type: "INVOICE" | "CREDIT_NOTE";
  issuedAt: Date | null;
  dueAt: Date | null;
  createdAt: Date;
  isCisReverseCharge: boolean;
}

export interface QboInvoicePayload {
  DocNumber: string;
  TxnDate: string;
  DueDate?: string;
  CustomerRef: { value: string };
  Line: QboSalesLine[];
  PrivateNote?: string;
  // CreditMemo-only flag kept off the wire — endpoint choice encodes it.
}

/**
 * Invoice / CreditMemo payload. Every confirmed line maps to a real QBO item
 * (labour lines → labourItem, everything else → materialsItem).
 */
export function buildQboInvoicePayload(
  invoice: QboInvoiceInput,
  lineItems: QboInvoiceLineInput[],
  customerRemoteId: string,
  options: QboInvoiceOptions,
): QboInvoicePayload {
  const lines = lineItems
    .filter((li) => li.isConfirmed)
    .map((li) => buildQboSalesLine(li, invoice.isCisReverseCharge, options));
  if (lines.length === 0) {
    throw new QboPushError(`Invoice ${invoice.invoiceNumber} has no confirmed line items to push`);
  }

  const payload: QboInvoicePayload = {
    DocNumber: invoice.invoiceNumber,
    TxnDate: qboDate(invoice.issuedAt ?? invoice.createdAt),
    CustomerRef: { value: customerRemoteId },
    Line: lines,
  };
  if (invoice.dueAt) payload.DueDate = qboDate(invoice.dueAt);
  const note = invoice.isCisReverseCharge ? "CIS reverse charge" : "Pushed from Quotation Master";
  payload.PrivateNote = note;
  return payload;
}

export interface QboPaymentInput {
  amountPence: number | bigint;
  receivedAt: Date;
  reference: string | null;
  paymentRef: string | null;
}

export interface QboPaymentPayload {
  TotalAmt: number;
  CustomerRef: { value: string };
  TxnDate: string;
  Line: Array<{
    Amount: number;
    LinkedTxn: Array<{ TxnId: string; TxnType: "Invoice" }>;
  }>;
  PaymentMethod?: string;
  PrivateNote?: string;
}

export function buildQboPaymentPayload(
  payment: QboPaymentInput,
  invoiceRemoteId: string,
  customerRemoteId: string,
): QboPaymentPayload {
  const amount = typeof payment.amountPence === "bigint" ? payment.amountPence : BigInt(payment.amountPence);
  if (amount <= 0n) {
    throw new QboPushError("Payment amount must be positive to push to QuickBooks");
  }
  const payload: QboPaymentPayload = {
    TotalAmt: qboAmount(payment.amountPence),
    CustomerRef: { value: customerRemoteId },
    TxnDate: qboDate(payment.receivedAt),
    Line: [
      {
        Amount: qboAmount(payment.amountPence),
        LinkedTxn: [{ TxnId: invoiceRemoteId, TxnType: "Invoice" }],
      },
    ],
  };
  const reference = (payment.paymentRef ?? payment.reference ?? "").trim();
  if (reference) payload.PrivateNote = reference.slice(0, 4000);
  return payload;
}

export interface QboBillLineInput {
  description: string;
  quantity: number;
  unitCostPence: bigint | number;
  totalPence: bigint | number; // net of VAT
  vatRateBp: number;
}

export interface QboBillInput {
  billNumber: string;
  dateIssued: Date;
  notes: string | null;
}

export interface QboBillPayload {
  VendorRef: { value: string };
  DocNumber: string;
  TxnDate: string;
  DueDate?: string;
  Line: Array<{
    DetailType: "AccountBasedExpenseLineDetail";
    Amount: number;
    Description: string;
    AccountBasedExpenseLineDetail: {
      AccountRef: { value: string };
      TaxCodeRef?: { value: string };
    };
  }>;
  PrivateNote?: string;
}

/**
 * Bill payload — account-based expense lines against the mapped purchases
 * account (items are an invoice-side concept; bills stay account-based so no
 * purchase items need to exist in the customer's QBO).
 */
export function buildQboBillPayload(
  bill: QboBillInput,
  lineItems: QboBillLineInput[],
  vendorRemoteId: string,
  expenseAccountId: string,
): QboBillPayload {
  if (lineItems.length === 0) {
    throw new QboPushError(`Supplier bill ${bill.billNumber} has no line items to push`);
  }
  if (!expenseAccountId.trim()) {
    throw new QboPushError("QBO expense account is not mapped — set it in Settings → Integrations");
  }

  const lines = lineItems.map((li) => {
    const net = typeof li.totalPence === "bigint" ? Number(li.totalPence) : li.totalPence;
    const taxCode = qboTaxCodeFor(li.vatRateBp, "purchase");
    return {
      DetailType: "AccountBasedExpenseLineDetail" as const,
      Amount: qboAmount(net),
      Description: li.description.trim() || "Line item",
      AccountBasedExpenseLineDetail: {
        AccountRef: { value: expenseAccountId },
        ...(taxCode ? { TaxCodeRef: { value: taxCode } } : {}),
      },
    };
  });

  const payload: QboBillPayload = {
    VendorRef: { value: vendorRemoteId },
    DocNumber: bill.billNumber,
    TxnDate: qboDate(bill.dateIssued),
    Line: lines,
  };
  const reference = (bill.notes ?? "").trim();
  if (reference) payload.PrivateNote = reference.slice(0, 4000);
  return payload;
}

export interface QboBillPaymentInput {
  amountPence: bigint | number;
  paidAt: Date;
}

export interface QboBillPaymentPayload {
  VendorRef: { value: string };
  TotalAmt: number;
  TxnDate: string;
  Line: Array<{
    Amount: number;
    LinkedTxn: Array<{ TxnId: string; TxnType: "Bill" }>;
  }>;
}

export function buildQboBillPaymentPayload(
  payment: QboBillPaymentInput,
  billRemoteId: string,
  vendorRemoteId: string,
): QboBillPaymentPayload {
  const amount = typeof payment.amountPence === "bigint" ? payment.amountPence : BigInt(payment.amountPence);
  if (amount <= 0n) {
    throw new QboPushError("Bill payment amount must be positive to push to QuickBooks");
  }
  return {
    VendorRef: { value: vendorRemoteId },
    TotalAmt: qboAmount(payment.amountPence),
    TxnDate: qboDate(payment.paidAt),
    Line: [
      {
        Amount: qboAmount(payment.amountPence),
        LinkedTxn: [{ TxnId: billRemoteId, TxnType: "Bill" }],
      },
    ],
  };
}

export interface QboPurchaseLineInput {
  description: string;
  amountPence: bigint | number; // gross (inclusive of any VAT)
  vatRateBp: number | null;
}

export interface QboPurchaseInput {
  date: Date;
  reference: string | null; // stored in PrivateNote for idempotent adoption
}

export interface QboPurchasePayload {
  PaymentType: "Check";
  AccountRef: { value: string };
  TxnDate: string;
  Line: Array<{
    DetailType: "AccountBasedExpenseLineDetail";
    Amount: number;
    Description: string;
    AccountBasedExpenseLineDetail: {
      AccountRef: { value: string };
      TaxCodeRef?: { value: string };
    };
  }>;
  PrivateNote: string;
}

/**
 * Spend-money Purchase (Check) — used for both expenses and mileage claims.
 * The QBO local id rides in PrivateNote so re-pushes adopt instead of
 * duplicating (QBO has no reference field on Purchase).
 */
export function buildQboPurchasePayload(
  txn: QboPurchaseInput,
  line: QboPurchaseLineInput,
  expenseAccountId: string,
  bankAccountId: string,
): QboPurchasePayload {
  const gross = typeof line.amountPence === "bigint" ? line.amountPence : BigInt(line.amountPence);
  if (gross <= 0n) {
    throw new QboPushError("Amount must be positive to push a purchase to QuickBooks");
  }
  if (!bankAccountId.trim()) {
    throw new QboPushError("QBO bank account is not mapped — set it in Settings → Integrations");
  }
  if (!expenseAccountId.trim()) {
    throw new QboPushError("QBO expense account is not mapped — set it in Settings → Integrations");
  }
  const taxCode = qboTaxCodeFor(line.vatRateBp, "purchase");
  const payload: QboPurchasePayload = {
    PaymentType: "Check",
    AccountRef: { value: bankAccountId },
    TxnDate: qboDate(txn.date),
    Line: [
      {
        DetailType: "AccountBasedExpenseLineDetail",
        Amount: qboAmount(gross),
        Description: line.description.trim() || "Expense",
        AccountBasedExpenseLineDetail: {
          AccountRef: { value: expenseAccountId },
          ...(taxCode ? { TaxCodeRef: { value: taxCode } } : {}),
        },
      },
    ],
    PrivateNote: "",
  };
  const reference = (txn.reference ?? "").trim();
  payload.PrivateNote = `Quotation Master ${reference}`.slice(0, 4000);
  return payload;
}

// ---------------------------------------------------------------------------
// Items/Accounts mapping — which QBO entities the push posts to.
// Stored as JSON in BusinessSettings.qboAccountMappingJson. No universal
// defaults exist (every QBO company has its own chart/items), so blanks must
// be filled in Settings → Integrations before the first push.
// ---------------------------------------------------------------------------

export interface QboAccountMapping {
  /** Sales-side item for labour lines (lines with labourHours). */
  labourItemId: string;
  /** Sales-side item for all other invoice lines (materials default). */
  materialsItemId: string;
  /** Sales-side item reserved for sundry lines (future per-category mapping). */
  sundryItemId: string;
  /** Default expense account for supplier bill lines. */
  expenseAccountId: string;
  /** Bank account Purchase (expense/mileage) money leaves from. */
  bankAccountId: string;
  /** HMRC category code → expense account override (expenses post here). */
  hmrcCategoryOverrides: Record<string, string>;
}

export const DEFAULT_QBO_ACCOUNT_MAPPING: QboAccountMapping = {
  labourItemId: "",
  materialsItemId: "",
  sundryItemId: "",
  expenseAccountId: "",
  bankAccountId: "",
  hmrcCategoryOverrides: {},
};

type QboMappingKey =
  | "labourItemId"
  | "materialsItemId"
  | "sundryItemId"
  | "expenseAccountId"
  | "bankAccountId";

export function parseQboAccountMapping(raw: string | null | undefined): QboAccountMapping {
  if (!raw) return { ...DEFAULT_QBO_ACCOUNT_MAPPING, hmrcCategoryOverrides: {} };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return { ...DEFAULT_QBO_ACCOUNT_MAPPING, hmrcCategoryOverrides: {} };
    }
    const obj = parsed as Record<string, unknown>;
    const str = (key: QboMappingKey): string => {
      const value = obj[key];
      return typeof value === "string" && value.trim() ? value.trim() : DEFAULT_QBO_ACCOUNT_MAPPING[key];
    };
    const overrides: Record<string, string> = {};
    const rawOverrides = obj.hmrcCategoryOverrides;
    if (typeof rawOverrides === "object" && rawOverrides !== null) {
      for (const [rawCode, value] of Object.entries(rawOverrides as Record<string, unknown>)) {
        const code = rawCode.trim();
        if (code && typeof value === "string" && value.trim()) overrides[code] = value.trim();
      }
    }
    return {
      labourItemId: str("labourItemId"),
      materialsItemId: str("materialsItemId"),
      sundryItemId: str("sundryItemId"),
      expenseAccountId: str("expenseAccountId"),
      bankAccountId: str("bankAccountId"),
      hmrcCategoryOverrides: overrides,
    };
  } catch {
    return { ...DEFAULT_QBO_ACCOUNT_MAPPING, hmrcCategoryOverrides: {} };
  }
}

/** Settings-row mapping for a business (defaults when unset/unparseable). */
export async function getQboAccountMapping(businessId: string): Promise<QboAccountMapping> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
    select: { qboAccountMappingJson: true },
  });
  return parseQboAccountMapping(settings?.qboAccountMappingJson);
}

/** Expense account an expense posts to: HMRC-category override, else default. */
export function expenseAccountIdFor(mapping: QboAccountMapping, hmrcCategoryCode: string): string {
  return mapping.hmrcCategoryOverrides[hmrcCategoryCode] ?? mapping.expenseAccountId;
}

/** Local pre-flight: which required mappings are still blank. */
export function missingAccountCodes(mapping: QboAccountMapping): string[] {
  const required: Array<[string, string]> = [
    ["labour item", mapping.labourItemId],
    ["materials item", mapping.materialsItemId],
    ["expense account", mapping.expenseAccountId],
    ["bank account", mapping.bankAccountId],
  ];
  return required.filter(([, value]) => !value.trim()).map(([label]) => label);
}

// ---------------------------------------------------------------------------
// Push context & sync-link DAO (tenant-scoped: businessId on every query)
// ---------------------------------------------------------------------------

interface QboPushContext {
  /** QBO company id — lives in the URL path on every request. */
  realmId: string;
}

async function getPushContext(businessId: string): Promise<QboPushContext | null> {
  const [settings, connection] = await Promise.all([
    db.businessSettings.findUnique({
      where: { businessId },
      select: { qboPushEnabled: true },
    }),
    db.oAuthConnection.findUnique({
      where: { businessId_provider: { businessId, provider: "quickbooks" } },
      select: { providerUserId: true },
    }),
  ]);
  if (!settings?.qboPushEnabled) return null;
  if (!connection?.providerUserId) return null;
  return { realmId: connection.providerUserId };
}

/** Feature flag check: push enabled AND a usable QuickBooks connection exists. */
export async function isQboPushEnabled(businessId: string): Promise<boolean> {
  return (await getPushContext(businessId)) !== null;
}

type SyncLinkRow = {
  status: QboSyncStatus;
  remoteId: string | null;
  lastError: string | null;
  lastPushedAt: Date | null;
  updatedAt: Date;
};

function stateFromLink(link: SyncLinkRow): QboSyncState {
  return {
    status: link.status,
    remoteId: link.remoteId,
    lastError: link.lastError,
    lastPushedAt: link.lastPushedAt?.toISOString() ?? null,
    updatedAt: link.updatedAt.toISOString(),
  };
}

async function findLink(businessId: string, entity: QboSyncEntity, localId: string) {
  return db.qboSyncLink.findFirst({ where: { businessId, entity, localId } });
}

interface LinkWrite {
  status: QboSyncStatus;
  remoteId?: string | null;
  lastError?: string | null;
  lastPushedAt?: Date | null;
}

async function upsertLink(businessId: string, entity: QboSyncEntity, localId: string, data: LinkWrite) {
  return db.qboSyncLink.upsert({
    where: { businessId_entity_localId: { businessId, entity, localId } },
    create: {
      businessId,
      entity,
      localId,
      status: data.status,
      remoteId: data.remoteId ?? null,
      lastError: data.lastError ?? null,
      lastPushedAt: data.lastPushedAt ?? null,
    },
    update: {
      status: data.status,
      ...(data.remoteId !== undefined ? { remoteId: data.remoteId } : {}),
      ...(data.lastError !== undefined ? { lastError: data.lastError } : {}),
      ...(data.lastPushedAt !== undefined ? { lastPushedAt: data.lastPushedAt } : {}),
    },
  });
}

/**
 * Current sync state for one record. NOT_CONFIGURED when push is disabled /
 * disconnected or the record has never been pushed.
 */
export async function getQboSyncState(
  businessId: string,
  entity: QboSyncEntity,
  localId: string,
): Promise<QboSyncState> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return notConfigured();
  const link = await findLink(businessId, entity, localId);
  return link ? stateFromLink(link) : notConfigured();
}

export interface QboPushHealth {
  /** BusinessSettings.qboPushEnabled — the Phase C.2 feature flag. */
  enabled: boolean;
  /** An OAuth connection with a QBO realm exists. */
  connected: boolean;
  /** enabled && connected — what the push pipeline checks before every call. */
  pushReady: boolean;
  /** QBO has a single accounting scope covering read+write. */
  hasWriteScopes: boolean;
  /** QBO realm (company) id. */
  providerUserId: string;
  expiresAt: string | null;
  connectedAt: string | null;
}

/** Connection health for the settings UI — safe to call with push disabled. */
export async function getQboPushHealth(businessId: string): Promise<QboPushHealth> {
  const [settings, connection] = await Promise.all([
    db.businessSettings.findUnique({ where: { businessId }, select: { qboPushEnabled: true } }),
    db.oAuthConnection.findUnique({
      where: { businessId_provider: { businessId, provider: "quickbooks" } },
      select: { providerUserId: true, expiresAt: true, createdAt: true, scope: true },
    }),
  ]);
  const enabled = Boolean(settings?.qboPushEnabled);
  const connected = Boolean(connection?.providerUserId);
  const scope = connection?.scope ?? "";
  return {
    enabled,
    connected,
    pushReady: enabled && connected,
    hasWriteScopes: scope.includes("com.intuit.quickbooks.accounting"),
    providerUserId: connection?.providerUserId ?? "",
    expiresAt: connection?.expiresAt.toISOString() ?? null,
    connectedAt: connection?.createdAt.toISOString() ?? null,
  };
}

// ---------------------------------------------------------------------------
// HTTP client — bearer token (shared refresh path), realm in URL, 429 retry
// ---------------------------------------------------------------------------

interface QboHttpResult {
  status: number;
  ok: boolean;
  body: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(ms, 0)));
}

class QboPushClient {
  constructor(
    private readonly businessId: string,
    private readonly realmId: string,
  ) {}

  async request(
    method: "GET" | "POST",
    path: string,
    options: { body?: unknown; params?: Record<string, string>; allowRetry?: boolean } = {},
  ): Promise<QboHttpResult> {
    const token = await getValidAccessToken(this.businessId, "quickbooks");
    const base = await getQbApiBase(this.businessId);

    const url = new URL(`${base}/${this.realmId}/${path}`);
    url.searchParams.set("minorversion", QB_MINOR_VERSION);
    for (const [key, value] of Object.entries(options.params ?? {})) {
      url.searchParams.set(key, value);
    }

    const response = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.status === 429 && options.allowRetry !== false) {
      const retryAfter = parseInt(response.headers.get("Retry-After") ?? "60", 10);
      await sleep(retryAfter * 1000);
      return this.request(method, path, { ...options, allowRetry: false });
    }

    const body = await response.text();
    return { status: response.status, ok: response.ok, body };
  }
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------

function parseJson(body: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** QBO entity wrapper names as they appear in responses. */
const QBO_ENTITY_WRAPPER = {
  customer: "Customer",
  vendor: "Vendor",
  invoice: "Invoice",
  creditmemo: "CreditMemo",
  payment: "Payment",
  bill: "Bill",
  billpayment: "BillPayment",
  purchase: "Purchase",
} as const;
type QboEntityPath = keyof typeof QBO_ENTITY_WRAPPER;

function extractQboEntity(body: string, path: QboEntityPath): Record<string, unknown> | null {
  const json = parseJson(body);
  const wrapper = json?.[QBO_ENTITY_WRAPPER[path]];
  if (wrapper && typeof wrapper === "object") return wrapper as Record<string, unknown>;
  return null;
}

function extractRemoteId(body: string, path: QboEntityPath): string | null {
  const entity = extractQboEntity(body, path);
  const id = entity?.Id;
  return typeof id === "string" && id ? id : null;
}

function extractSyncToken(body: string, path: QboEntityPath): string | null {
  const entity = extractQboEntity(body, path);
  const token = entity?.SyncToken;
  return typeof token === "string" ? token : null;
}

function extractFaultCodes(body: string): number[] {
  const json = parseJson(body);
  const fault = json?.Fault as { Error?: Array<{ code?: unknown }> } | undefined;
  if (!fault || !Array.isArray(fault.Error)) return [];
  return fault.Error.map((e) => (typeof e.code === "number" ? e.code : parseInt(String(e.code), 10))).filter((n) => !Number.isNaN(n));
}

/** QBO duplicate markers: 6000 (DocNumber taken) + duplicate-text fallbacks. */
function isDuplicateResponse(res: QboHttpResult): boolean {
  if (res.status !== 400) return false;
  if (extractFaultCodes(res.body).includes(6000)) return true;
  return /already exists|duplicate|already been taken/i.test(res.body);
}

function pushError(res: QboHttpResult): QboPushError {
  const detail = res.body.slice(0, 500);
  const hint =
    res.status === 401 || res.status === 403
      ? " — reconnect QuickBooks (Settings → Integrations) to refresh access"
      : "";
  return new QboPushError(`QuickBooks API error ${res.status}: ${detail}${hint}`, res.status);
}

function truncateError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH)}…` : message;
}

/** QBO SQL string literal — single quotes doubled. */
function escapeQboString(value: string): string {
  return value.replace(/'/g, "''");
}

/** Query-first matching entity Id (QBO query endpoint, 1-based, no pagination needed for adopt). */
async function queryQboId(
  client: QboPushClient,
  entityPath: QboEntityPath,
  where: string,
): Promise<string | null> {
  const res = await client.request("GET", "query", { params: { query: `SELECT Id FROM ${QBO_ENTITY_WRAPPER[entityPath]} WHERE ${where}` } });
  if (!res.ok) return null;
  const json = parseJson(res.body);
  const queryResponse = json?.QueryResponse as Record<string, unknown> | undefined;
  const rows = queryResponse?.[QBO_ENTITY_WRAPPER[entityPath]];
  if (Array.isArray(rows) && rows.length > 0) {
    const first = rows[0] as Record<string, unknown>;
    if (typeof first.Id === "string" && first.Id) return first.Id;
  }
  return null;
}

/** Fetch the current SyncToken for an update (QBO requires a fresh one). */
async function fetchSyncToken(
  client: QboPushClient,
  entityPath: QboEntityPath,
  remoteId: string,
): Promise<{ syncToken: string; missing: boolean }> {
  const res = await client.request("GET", `${entityPath}/${remoteId}`);
  if (res.status === 404) return { syncToken: "", missing: true };
  if (!res.ok) throw pushError(res);
  const syncToken = extractSyncToken(res.body, entityPath);
  if (syncToken === null) throw new QboPushError(`QuickBooks returned no SyncToken for ${entityPath} ${remoteId}`, res.status);
  return { syncToken, missing: false };
}

/**
 * Upsert helper shared by every entity: update via POST ?operation=update
 * with a freshly-fetched SyncToken, recreate on 404, adopt on duplicates.
 */
async function upsertRemote(
  client: QboPushClient,
  entityPath: QboEntityPath,
  payload: Record<string, unknown>,
  options: {
    remoteId: string | null;
    adopt: () => Promise<string | null>;
  },
): Promise<string> {
  const { remoteId, adopt } = options;

  if (remoteId) {
    const { syncToken, missing } = await fetchSyncToken(client, entityPath, remoteId);
    if (!missing) {
      const update = await client.request("POST", entityPath, {
        params: { operation: "update" },
        body: { ...payload, Id: remoteId, SyncToken: syncToken },
      });
      if (update.ok) return extractRemoteId(update.body, entityPath) ?? remoteId;
      if (update.status !== 404) {
        if (isDuplicateResponse(update)) {
          const adopted = await adopt();
          if (adopted) return adopted;
        }
        throw pushError(update);
      }
      // 404 — deleted in QuickBooks since the last push; recreate below.
    }
  }

  const create = await client.request("POST", entityPath, { body: payload });
  if (create.ok) {
    const id = extractRemoteId(create.body, entityPath);
    if (id) return id;
    throw new QboPushError(`QuickBooks accepted the ${entityPath} but returned no Id`, create.status);
  }
  if (isDuplicateResponse(create)) {
    const adopted = await adopt();
    if (adopted) return adopted;
  }
  throw pushError(create);
}

// ---------------------------------------------------------------------------
// Push runner — PENDING before the call, SYNCED/ERROR after, never throws
// ---------------------------------------------------------------------------

async function runPush(
  ctx: QboPushContext,
  businessId: string,
  entity: QboSyncEntity,
  localId: string,
  exec: (remoteId: string | null, client: QboPushClient) => Promise<string>,
): Promise<QboPushOutcome> {
  const existing = await findLink(businessId, entity, localId);
  await upsertLink(businessId, entity, localId, {
    status: "PENDING",
    remoteId: existing?.remoteId ?? null,
  });

  const client = new QboPushClient(businessId, ctx.realmId);
  try {
    const remoteId = await exec(existing?.remoteId ?? null, client);
    const link = await upsertLink(businessId, entity, localId, {
      status: "SYNCED",
      remoteId,
      lastError: null,
      lastPushedAt: new Date(),
    });
    return { pushed: true, state: stateFromLink(link) };
  } catch (e) {
    const message = truncateError(e);
    const link = await upsertLink(businessId, entity, localId, { status: "ERROR", lastError: message });
    log("warn", "qbo.push_failed", {
      businessId,
      entity,
      localId,
      httpStatus: e instanceof QboPushError ? (e.status ?? null) : null,
      error: message,
    });
    return { pushed: true, state: stateFromLink(link) };
  }
}

// ---------------------------------------------------------------------------
// pushClient — Customer
// ---------------------------------------------------------------------------

export async function pushClient(businessId: string, clientId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };

  const client = await db.client.findFirst({ where: { id: clientId, businessId, deletedAt: null } });
  if (!client) throw new ApiError("Client not found", 404);

  const payload = buildQboCustomerPayload(client);

  return runPush(ctx, businessId, "client", clientId, async (remoteId, api) =>
    upsertRemote(api, "customer", payload as unknown as Record<string, unknown>, {
      remoteId,
      adopt: () => queryQboId(api, "customer", `DisplayName = '${escapeQboString(payload.DisplayName)}'`),
    }),
  );
}

// ---------------------------------------------------------------------------
// pushInvoice — Invoice / CreditMemo (cascades client + payments)
// ---------------------------------------------------------------------------

interface InvoiceRow {
  id: string;
  clientId: string | null;
  invoiceNumber: string;
  type: "INVOICE" | "CREDIT_NOTE";
  status: string;
  issuedAt: Date | null;
  dueAt: Date | null;
  createdAt: Date;
  isCisReverseCharge: boolean;
  billToName: string | null;
  billToCompanyName: string | null;
}

/** QBO requires an existing Customer — find-or-create from the bill-to snapshot. */
async function resolveInvoiceCustomer(
  businessId: string,
  invoice: InvoiceRow,
  api: QboPushClient,
): Promise<string> {
  if (invoice.clientId) {
    const existingLink = await findLink(businessId, "client", invoice.clientId);
    if (existingLink?.status === "SYNCED" && existingLink.remoteId) {
      return existingLink.remoteId;
    }
    try {
      const outcome = await pushClient(businessId, invoice.clientId);
      if (outcome.state.status === "SYNCED" && outcome.state.remoteId) {
        return outcome.state.remoteId;
      }
      if (outcome.state.status !== "NOT_CONFIGURED") {
        throw new QboPushError(
          `Linked client could not be pushed to QuickBooks: ${outcome.state.lastError ?? "unknown error"}`,
        );
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      // Client hard-deleted — fall through to the bill-to snapshot.
    }
  }

  const name = invoice.billToCompanyName?.trim() || invoice.billToName?.trim();
  if (!name) {
    throw new QboPushError(
      "Invoice has no bill-to name and no linked client — cannot create the QuickBooks customer",
    );
  }
  const existingId = await queryQboId(api, "customer", `DisplayName = '${escapeQboString(name)}'`);
  if (existingId) return existingId;
  const created = await api.request("POST", "customer", {
    body: { DisplayName: name },
  });
  if (created.ok) {
    const id = extractRemoteId(created.body, "customer");
    if (id) return id;
  }
  throw pushError(created);
}

async function pushPaymentsForInvoice(businessId: string, invoiceId: string): Promise<void> {
  const payments = await db.invoicePayment.findMany({
    where: { businessId, invoiceId },
    select: { id: true },
  });
  for (const payment of payments) {
    try {
      await pushPayment(businessId, payment.id);
    } catch (e) {
      log("warn", "qbo.payment_push_failed", {
        businessId,
        invoiceId,
        paymentId: payment.id,
        error: truncateError(e),
      });
    }
  }
}

export async function pushInvoice(businessId: string, invoiceId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getQboAccountMapping(businessId);

  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    include: { lineItems: { orderBy: { sortOrder: "asc" } } },
  });
  if (!invoice) throw new ApiError("Invoice not found", 404);

  // Credit notes push to QBO's CreditMemo entity; everything else to Invoice.
  const entityPath: QboEntityPath = invoice.type === "CREDIT_NOTE" ? "creditmemo" : "invoice";

  const invoiceInput: QboInvoiceInput = {
    invoiceNumber: invoice.invoiceNumber,
    type: invoice.type,
    issuedAt: invoice.issuedAt,
    dueAt: invoice.dueAt,
    createdAt: invoice.createdAt,
    isCisReverseCharge: invoice.isCisReverseCharge,
  };
  const lineItems: QboInvoiceLineInput[] = invoice.lineItems.map((li) => ({
    description: li.description,
    quantity: li.quantity,
    unitCostPence: li.unitCostPence === null ? null : Number(li.unitCostPence),
    labourHours: li.labourHours,
    labourRatePencePerHour:
      li.labourRatePencePerHour === null ? null : Number(li.labourRatePencePerHour),
    vatRateBp: li.vatRateBp,
    isConfirmed: li.isConfirmed,
  }));

  const outcome = await runPush(
    ctx,
    businessId,
    "invoice",
    invoiceId,
    async (remoteId, api) => {
      const invoiceRow: InvoiceRow = {
        id: invoice.id,
        clientId: invoice.clientId,
        invoiceNumber: invoice.invoiceNumber,
        type: invoice.type,
        status: invoice.status,
        issuedAt: invoice.issuedAt,
        dueAt: invoice.dueAt,
        createdAt: invoice.createdAt,
        isCisReverseCharge: invoice.isCisReverseCharge,
        billToName: invoice.billToName,
        billToCompanyName: invoice.billToCompanyName,
      };
      const customerRemoteId = await resolveInvoiceCustomer(businessId, invoiceRow, api);

      if (!mapping.labourItemId.trim() || !mapping.materialsItemId.trim()) {
        throw new QboPushError(
          "QBO items are not mapped — set the labour/materials items in Settings → Integrations",
        );
      }

      const payload = buildQboInvoicePayload(invoiceInput, lineItems, customerRemoteId, {
        labourItem: { value: mapping.labourItemId },
        materialsItem: { value: mapping.materialsItemId },
      });

      return upsertRemote(api, entityPath, payload as unknown as Record<string, unknown>, {
        remoteId,
        adopt: () =>
          queryQboId(
            api,
            entityPath,
            `DocNumber = '${escapeQboString(payload.DocNumber)}'`,
          ),
      });
    },
  );

  // Keep QuickBooks' paid amount honest: push any payments recorded while offline.
  if (outcome.state.status === "SYNCED" && invoice.type === "INVOICE") {
    await pushPaymentsForInvoice(businessId, invoiceId);
  }

  return outcome;
}

// ---------------------------------------------------------------------------
// pushPayment — Payment linked to an Invoice
// ---------------------------------------------------------------------------

async function ensureInvoiceSynced(
  businessId: string,
  invoiceId: string,
  api: QboPushClient,
): Promise<{ invoiceRemoteId: string; customerRemoteId: string }> {
  const link = await findLink(businessId, "invoice", invoiceId);
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { id: true, clientId: true, billToName: true, billToCompanyName: true, invoiceNumber: true, type: true, issuedAt: true, dueAt: true, createdAt: true, isCisReverseCharge: true, status: true },
  });
  if (!invoice) throw new ApiError("Invoice not found", 404);

  if (!(link?.status === "SYNCED" && link.remoteId)) {
    // pushInvoice cascades payments on success — callers re-check afterwards.
    const outcome = await pushInvoice(businessId, invoiceId);
    if (outcome.state.status !== "SYNCED" || !outcome.state.remoteId) {
      throw new QboPushError(
        `Invoice could not be pushed to QuickBooks first: ${outcome.state.lastError ?? "unknown error"}`,
      );
    }
  }

  const invoiceLink = await findLink(businessId, "invoice", invoiceId);
  if (!invoiceLink?.remoteId) {
    throw new QboPushError("Invoice has no QuickBooks id after sync");
  }

  const customerRemoteId = await resolveInvoiceCustomer(
    businessId,
    {
      id: invoice.id,
      clientId: invoice.clientId,
      invoiceNumber: invoice.invoiceNumber,
      type: invoice.type,
      status: invoice.status,
      issuedAt: invoice.issuedAt,
      dueAt: invoice.dueAt,
      createdAt: invoice.createdAt,
      isCisReverseCharge: invoice.isCisReverseCharge,
      billToName: invoice.billToName,
      billToCompanyName: invoice.billToCompanyName,
    },
    api,
  );

  return { invoiceRemoteId: invoiceLink.remoteId, customerRemoteId };
}

export async function pushPayment(businessId: string, paymentId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };

  const payment = await db.invoicePayment.findFirst({
    where: { id: paymentId, businessId },
    include: { invoice: { select: { id: true, type: true } } },
  });
  if (!payment) throw new ApiError("Payment not found", 404);

  if (payment.invoice.type === "CREDIT_NOTE") {
    // Credit-note movements are allocations, not payments — QBO handles them
    // on the CreditMemo itself. Skip rather than send a payload QBO rejects.
    log("info", "qbo.payment_push_skipped", { businessId, paymentId, reason: "credit_note" });
    const link = await findLink(businessId, "payment", paymentId);
    return { pushed: false, state: link ? stateFromLink(link) : notConfigured() };
  }

  const existing = await findLink(businessId, "payment", paymentId);
  if (existing?.status === "SYNCED" && existing.remoteId) {
    return { pushed: false, state: stateFromLink(existing) }; // idempotent no-op
  }

  const client = new QboPushClient(businessId, ctx.realmId);
  const { invoiceRemoteId, customerRemoteId } = await ensureInvoiceSynced(
    businessId,
    payment.invoice.id,
    client,
  );

  // The invoice cascade inside ensureInvoiceSynced may have pushed this very
  // payment — re-check before writing a second remote row.
  const afterEnsure = await findLink(businessId, "payment", paymentId);
  if (afterEnsure?.status === "SYNCED" && afterEnsure.remoteId) {
    return { pushed: false, state: stateFromLink(afterEnsure) };
  }

  const payload = buildQboPaymentPayload(
    {
      amountPence: payment.amountPence,
      receivedAt: payment.receivedAt,
      reference: payment.reference,
      paymentRef: payment.paymentRef,
    },
    invoiceRemoteId,
    customerRemoteId,
  );

  return runPush(ctx, businessId, "payment", paymentId, async (remoteId, api) =>
    upsertRemote(api, "payment", payload as unknown as Record<string, unknown>, {
      remoteId,
      // Payments have no adoptable natural key — a duplicate create is a hard error.
      adopt: async () => null,
    }),
  );
}

// ---------------------------------------------------------------------------
// pushSupplier — Vendor (used by supplier bill pushes)
// ---------------------------------------------------------------------------

export async function pushSupplier(businessId: string, supplierId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };

  const supplier = await db.supplier.findFirst({ where: { id: supplierId, businessId } });
  if (!supplier) throw new ApiError("Supplier not found", 404);

  const payload = buildQboVendorPayload(supplier);

  return runPush(ctx, businessId, "supplier", supplierId, async (remoteId, api) =>
    upsertRemote(api, "vendor", payload as unknown as Record<string, unknown>, {
      remoteId,
      adopt: () => queryQboId(api, "vendor", `DisplayName = '${escapeQboString(payload.DisplayName)}'`),
    }),
  );
}

// ---------------------------------------------------------------------------
// pushSupplierBill — Bill + BillPayment leg (when the bill is paid)
// ---------------------------------------------------------------------------

async function resolveVendor(
  businessId: string,
  supplierId: string | null,
  api: QboPushClient,
): Promise<string> {
  if (supplierId) {
    const link = await findLink(businessId, "supplier", supplierId);
    if (link?.status === "SYNCED" && link.remoteId) return link.remoteId;
    const outcome = await pushSupplier(businessId, supplierId);
    if (outcome.state.status === "SYNCED" && outcome.state.remoteId) {
      return outcome.state.remoteId;
    }
    if (outcome.state.status !== "NOT_CONFIGURED") {
      throw new QboPushError(
        `Linked supplier could not be pushed to QuickBooks: ${outcome.state.lastError ?? "unknown error"}`,
      );
    }
  }
  void api;
  throw new QboPushError(
    "Supplier bill has no supplier — assign one to the bill before pushing to QuickBooks",
  );
}

async function pushBillPaymentLeg(
  ctx: QboPushContext,
  businessId: string,
  billId: string,
  billRemoteId: string,
  vendorRemoteId: string,
): Promise<void> {
  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
    select: { totalPence: true, datePaid: true },
  });
  if (!bill?.datePaid) return;

  const existing = await findLink(businessId, "bill_payment", billId);
  if (existing?.status === "SYNCED" && existing.remoteId) return; // idempotent

  const payload = buildQboBillPaymentPayload(
    { amountPence: bill.totalPence, paidAt: bill.datePaid },
    billRemoteId,
    vendorRemoteId,
  );

  await runPush(ctx, businessId, "bill_payment", billId, async (remoteId, api) =>
    upsertRemote(api, "billpayment", payload as unknown as Record<string, unknown>, {
      remoteId,
      adopt: async () => null,
    }),
  );
}

export async function pushSupplierBill(businessId: string, billId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getQboAccountMapping(businessId);

  const bill = await db.supplierBill.findFirst({
    where: { id: billId, businessId },
    include: {
      lineItems: { orderBy: { createdAt: "asc" } },
      supplier: { select: { id: true } },
    },
  });
  if (!bill) throw new ApiError("Supplier bill not found", 404);

  const billInput: QboBillInput = {
    billNumber: bill.billNumber,
    dateIssued: bill.dateIssued,
    notes: bill.notes,
  };
  const lineItems: QboBillLineInput[] = bill.lineItems.map((li) => ({
    description: li.description,
    quantity: li.quantity,
    unitCostPence: li.unitCostPence,
    totalPence: li.totalPence,
    vatRateBp: li.vatRateBp,
  }));

  const outcome = await runPush(ctx, businessId, "bill", billId, async (remoteId, api) => {
    const vendorRemoteId = await resolveVendor(businessId, bill.supplierId, api);
    const payload = buildQboBillPayload(billInput, lineItems, vendorRemoteId, mapping.expenseAccountId);

    const billRemoteId = await upsertRemote(api, "bill", payload as unknown as Record<string, unknown>, {
      remoteId,
      adopt: () => queryQboId(api, "bill", `DocNumber = '${escapeQboString(payload.DocNumber)}'`),
    });

    // Keep QuickBooks' paid state honest: push the payment once the bill is linked.
    try {
      await pushBillPaymentLeg(ctx, businessId, billId, billRemoteId, vendorRemoteId);
    } catch (e) {
      log("warn", "qbo.bill_payment_push_failed", {
        businessId,
        billId,
        error: truncateError(e),
      });
    }

    return billRemoteId;
  });

  return outcome;
}

// ---------------------------------------------------------------------------
// pushExpense — Purchase (Check) against the mapped bank + expense accounts
// ---------------------------------------------------------------------------

export async function pushExpense(businessId: string, expenseId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getQboAccountMapping(businessId);

  const expense = await db.businessExpense.findFirst({
    where: { id: expenseId, businessId },
    include: { hmrcCategory: { select: { code: true } } },
  });
  if (!expense) throw new ApiError("Expense not found", 404);

  const payload = buildQboPurchasePayload(
    { date: expense.date, reference: expense.id },
    {
      description: expense.description,
      amountPence: expense.amountPence,
      vatRateBp: expense.vatRateBp,
    },
    expenseAccountIdFor(mapping, expense.hmrcCategory.code),
    mapping.bankAccountId,
  );

  return runPush(ctx, businessId, "expense", expenseId, async (remoteId, api) =>
    upsertRemote(api, "purchase", payload as unknown as Record<string, unknown>, {
      remoteId,
      adopt: () =>
        queryQboId(api, "purchase", `PrivateNote = '${escapeQboString(payload.PrivateNote)}'`),
    }),
  );
}

// ---------------------------------------------------------------------------
// pushMileage — Purchase (Check) against the mapped bank + mileage account
// ---------------------------------------------------------------------------

export async function pushMileage(businessId: string, logId: string): Promise<QboPushOutcome> {
  const ctx = await getPushContext(businessId);
  if (!ctx) return { pushed: false, state: notConfigured() };
  const mapping = await getQboAccountMapping(businessId);

  const log = await db.mileageLog.findFirst({ where: { id: logId, businessId } });
  if (!log) throw new ApiError("Mileage log not found", 404);

  const purpose = log.purpose.trim() || "Business travel";
  const payload = buildQboPurchasePayload(
    { date: log.date, reference: log.id },
    {
      description: `Mileage ${log.distanceMiles} mi @ ${log.ratePerMilePence}p — ${purpose}`.slice(0, 4000),
      amountPence: log.amountPence,
      vatRateBp: null,
    },
    mapping.expenseAccountId,
    mapping.bankAccountId,
  );

  return runPush(ctx, businessId, "mileage", logId, async (remoteId, api) =>
    upsertRemote(api, "purchase", payload as unknown as Record<string, unknown>, {
      remoteId,
      adopt: () =>
        queryQboId(api, "purchase", `PrivateNote = '${escapeQboString(payload.PrivateNote)}'`),
    }),
  );
}

// ---------------------------------------------------------------------------
// Catalog — live Items + Accounts for the settings mapping UI
// ---------------------------------------------------------------------------

export interface QboCatalogItem {
  id: string;
  name: string;
  active: boolean;
}

export interface QboCatalogAccount {
  id: string;
  name: string;
  accountType: string;
  active: boolean;
}

export interface QboCatalog {
  items: QboCatalogItem[];
  accounts: QboCatalogAccount[];
  fetchedAt: string;
}

/** Active Products/Services + bank/expense Accounts for mapping dropdowns. */
export async function fetchQboCatalog(businessId: string): Promise<QboCatalog> {
  const ctx = await getPushContext(businessId);
  if (!ctx) {
    // Catalog requires a connection; health callers gate on connected first.
    const connection = await db.oAuthConnection.findUnique({
      where: { businessId_provider: { businessId, provider: "quickbooks" } },
      select: { providerUserId: true },
    });
    if (!connection?.providerUserId) throw new ApiError("QuickBooks is not connected", 409);
    return fetchCatalogWithRealm(businessId, connection.providerUserId);
  }
  return fetchCatalogWithRealm(businessId, ctx.realmId);
}

async function fetchCatalogWithRealm(businessId: string, realmId: string): Promise<QboCatalog> {
  const client = new QboPushClient(businessId, realmId);

  const [itemsRes, accountsRes] = await Promise.all([
    client.request("GET", "query", { params: { query: "SELECT Id, Name, Active FROM Item MAXRESULTS 1000" } }),
    client.request("GET", "query", { params: { query: "SELECT Id, Name, AccountType, Active FROM Account MAXRESULTS 1000" } }),
  ]);

  const parseRows = <T>(res: QboHttpResult, key: string): T[] => {
    if (!res.ok) return [];
    const json = parseJson(res.body);
    const rows = (json?.QueryResponse as Record<string, unknown> | undefined)?.[key];
    return Array.isArray(rows) ? (rows as T[]) : [];
  };

  const items = parseRows<{ Id: string; Name: string; Active?: boolean }>(itemsRes, "Item")
    .filter((row) => typeof row.Id === "string" && typeof row.Name === "string")
    .map((row) => ({ id: row.Id, name: row.Name, active: row.Active !== false }));

  const accounts = parseRows<{ Id: string; Name: string; AccountType?: string; Active?: boolean }>(
    accountsRes,
    "Account",
  )
    .filter((row) => typeof row.Id === "string" && typeof row.Name === "string")
    .map((row) => ({
      id: row.Id,
      name: row.Name,
      accountType: row.AccountType ?? "",
      active: row.Active !== false,
    }));

  if (!itemsRes.ok && !accountsRes.ok) {
    throw pushError(itemsRes.status >= accountsRes.status ? itemsRes : accountsRes);
  }

  log("info", "qbo.catalog_fetched", { businessId, items: items.length, accounts: accounts.length });
  return { items, accounts, fetchedAt: new Date().toISOString() };
}
