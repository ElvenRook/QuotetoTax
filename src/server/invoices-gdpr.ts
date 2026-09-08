import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { requireBusinessId } from "@/server/business-id";
import { retainUntilFor as retentionDate } from "@/lib/retention";

const RETAIN_INVOICES_YEARS = 6;

/**
 * Erase a client's personal data per UK GDPR erasure request. HMRC record-keeping
 * (6 years for invoices) overrides erasure for tax documents, so invoices keep
 * their amounts/dates/numbers but lose all PII links; related email records are
 * scheduled for hard deletion after the statutory retention period.
 */
export async function redactClientData(ownerId: string, clientId: string) {
  const businessId = await requireBusinessId(ownerId);
  return db.$transaction(async (tx) => {
    const client = await tx.client.findFirst({ where: { id: clientId, businessId } });
    if (!client) throw new ApiError("Client not found", 404);

    const erasedName = `[Erased client — ${new Date().toISOString().slice(0, 10)}]`;
    const retainUntil = retentionDate(new Date(), RETAIN_INVOICES_YEARS);

    // Erasure wins over HMRC record-keeping: invoices keep amounts, dates and
    // numbers (6-year retention) but lose every scrap of identifying text —
    // including the client name, which previously survived inside the title.
    await tx.invoice.updateMany({
      where: { businessId, clientId },
      data: { clientId: null, title: erasedName },
    });
    await tx.quotation.updateMany({
      where: { businessId, clientId },
      data: {
        clientId: null,
        siteContact: null,
        siteAddressLine1: null,
        siteAddressLine2: null,
        siteCity: null,
        sitePostcode: null,
      },
    });
    // Only match email records when the client has a stored email — an undefined
    // `to` would match every record in the business and redact unrelated mail.
    // Body/subject/error can all contain the client's name or address, so they
    // are redacted too, not just the recipient field.
    if (client.email) {
      await tx.emailRecord.updateMany({
        where: { businessId, to: client.email },
        data: { retainedUntil: retainUntil, to: "[erased]", subject: "[erased]", body: "[erased]", error: null },
      });
    }
    // Null out the client row (soft-delete pattern used across the app).
    await tx.client.update({
      where: { id: clientId },
      data: { deletedAt: new Date(), name: erasedName, companyName: null, addressLine1: null, addressLine2: null, city: null, county: null, postcode: null, phone: null, email: null, notes: null },
    });
    return { erased: true };
  });
}

/**
 * Storage-limitation sweep (UK GDPR Art. 5(1)(e), operator-run via
 * `npm run db:purge-retired`): invoices past their statutory retention window
 * keep what HMRC still needs — number, amounts, dates, status, payments,
 * line items and revision history — but lose every piece of client PII
 * (bill-to snapshot, client link, identifying title). The source quotation's
 * client PII is detached too. Idempotent; returns the counts affected.
 */
export async function purgeRetiredInvoiceData(now: Date = new Date()) {
  const expired = await db.invoice.findMany({
    where: { retainedUntil: { not: null, lte: now } },
    select: { id: true, sourceQuotationId: true },
  });
  if (expired.length === 0) return { invoices: 0, quotations: 0 };

  const quotationIds = [
    ...new Set(expired.map((e) => e.sourceQuotationId).filter((q): q is string => Boolean(q))),
  ];
  const retiredTitle = `[Retired invoice — ${now.toISOString().slice(0, 10)}]`;
  await db.$transaction([
    db.invoice.updateMany({
      where: { id: { in: expired.map((e) => e.id) } },
      data: {
        clientId: null,
        title: retiredTitle,
        billToName: null,
        billToCompanyName: null,
        billToAddressLine1: null,
        billToAddressLine2: null,
        billToCity: null,
        billToCounty: null,
        billToPostcode: null,
        billToPhone: null,
        billToEmail: null,
      },
    }),
    ...(quotationIds.length > 0
      ? [
          db.quotation.updateMany({
            where: { id: { in: quotationIds } },
            data: {
              clientId: null,
              siteContact: null,
              siteAddressLine1: null,
              siteAddressLine2: null,
              siteCity: null,
              sitePostcode: null,
            },
          }),
        ]
      : []),
  ]);
  return { invoices: expired.length, quotations: quotationIds.length };
}

/** Subject Access Request export — all personal data held about a client. */
export async function exportClientData(ownerId: string, clientId: string) {
  const businessId = await requireBusinessId(ownerId);
  const client = await db.client.findFirst({ where: { id: clientId, businessId } });
  if (!client) throw new ApiError("Client not found", 404);

  const [quotations, invoices, emails] = await Promise.all([
    db.quotation.findMany({ where: { businessId, clientId }, orderBy: { createdAt: "desc" }, select: { quoteNumber: true, title: true, status: true, createdAt: true, grandTotalPence: true } }),
    db.invoice.findMany({ where: { businessId, clientId }, orderBy: { createdAt: "desc" }, select: { invoiceNumber: true, title: true, status: true, issuedAt: true, dueAt: true, grandTotalPence: true, payments: { select: { amountPence: true, receivedAt: true } } } }),
    client.email
      ? db.emailRecord.findMany({ where: { businessId, to: client.email }, orderBy: { createdAt: "desc" }, select: { to: true, subject: true, status: true, sentAt: true, createdAt: true } })
      : Promise.resolve([]),
  ]);

  return {
    client: {
      name: client.name,
      companyName: client.companyName,
      addressLine1: client.addressLine1,
      addressLine2: client.addressLine2,
      city: client.city,
      county: client.county,
      postcode: client.postcode,
      phone: client.phone,
      email: client.email,
      notes: client.notes,
      createdAt: client.createdAt,
    },
    quotations: quotations.map((q) => ({ ...q, grandTotalPence: q.grandTotalPence ? Number(q.grandTotalPence) : null })),
    invoices: invoices.map((i) => ({ ...i, grandTotalPence: i.grandTotalPence ? Number(i.grandTotalPence) : null })),
    emailRecords: emails,
    exportedAt: new Date().toISOString(),
  };
}
