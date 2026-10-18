import { db } from "@/server/db";

/**
 * Seeds two fully-populated tenants (ownerA ↔ businessA, ownerB ↔ businessB)
 * with overlapping data. The DAO-level isolation tests in isolation.test.ts
 * then assert that neither tenant can read or write the other's rows.
 *
 * NOTE: this module is only imported AFTER the test file has overridden
 * process.env.DATABASE_URL / WEBHOOK_SECRET, so the Prisma client binds to
 * the throwaway integration database.
 */

export interface IsolationFixtures {
  ownerA: string;
  ownerB: string;
  orgA: string;
  orgB: string;
  businessA: string;
  businessB: string;
  clientA: string;
  clientB: string;
  quoteA: string;
  quoteB: string;
  invoiceA: string;
  invoiceB: string;
  paymentB: string;
  eventA: string;
  eventB: string;
  emailRecordA: string;
  workerA: string;
  workerB: string;
  jobA: string;
  jobB: string;
}

export async function seedIsolationFixtures(): Promise<IsolationFixtures> {
  const ownerA = await db.user.create({
    data: { name: "Owner A", email: "owner-a@isolation.test", emailVerified: true },
  });
  const ownerB = await db.user.create({
    data: { name: "Owner B", email: "owner-b@isolation.test", emailVerified: true },
  });

  const orgA = await db.organization.create({
    data: { id: "org-a-isol", name: "Org A", slug: "org-a-isol" },
  });
  const orgB = await db.organization.create({
    data: { id: "org-b-isol", name: "Org B", slug: "org-b-isol" },
  });

  const businessA = await db.business.create({
    data: { ownerId: ownerA.id, organizationId: orgA.id, name: "Acme Plumbing", slug: "acme-plumbing-isol-a" },
  });
  const businessB = await db.business.create({
    data: { ownerId: ownerB.id, organizationId: orgB.id, name: "Beta Electrics", slug: "beta-electrics-isol-b" },
  });

  await db.businessSettings.create({ data: { businessId: businessA.id } });
  await db.businessSettings.create({ data: { businessId: businessB.id, paymentTerms: "B-only terms" } });

  const clientA = await db.client.create({
    data: { businessId: businessA.id, organizationId: orgA.id, name: "Client A", email: "client-a@isolation.test" },
  });
  const clientB = await db.client.create({
    data: { businessId: businessB.id, organizationId: orgB.id, name: "Client B", email: "client-b@isolation.test" },
  });

  const quoteA = await db.quotation.create({
    data: {
      businessId: businessA.id,
      organizationId: null,
      clientId: clientA.id,
      quoteNumber: "QT-ISOL-A-1",
      title: "Quote A",
      createdById: ownerA.id,
    },
  });
  const quoteB = await db.quotation.create({
    data: {
      businessId: businessB.id,
      organizationId: null,
      clientId: clientB.id,
      quoteNumber: "QT-ISOL-B-1",
      title: "Quote B",
      createdById: ownerB.id,
    },
  });

  await db.quotationLineItem.create({
    data: { quotationId: quoteA.id, category: "LABOUR", description: "Item A", quantity: 1 },
  });
  await db.quotationLineItem.create({
    data: { quotationId: quoteB.id, category: "MATERIAL", description: "Item B", quantity: 2 },
  });

  const invoiceA = await db.invoice.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      clientId: clientA.id,
      invoiceNumber: "INV-ISOL-A-1",
      title: "Invoice A",
      createdById: ownerA.id,
    },
  });
  const invoiceB = await db.invoice.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      clientId: clientB.id,
      invoiceNumber: "INV-ISOL-B-1",
      title: "Invoice B",
      createdById: ownerB.id,
    },
  });

  await db.invoicePayment.create({ data: { invoiceId: invoiceA.id, businessId: businessA.id, organizationId: null, amountPence: 10000n, recordedById: ownerA.id } });
  const paymentB = await db.invoicePayment.create({
    data: { invoiceId: invoiceB.id, businessId: businessB.id, organizationId: null, amountPence: 20000n, recordedById: ownerB.id },
  });

  const eventA = await db.calendarEvent.create({
    data: { businessId: businessA.id, organizationId: null, title: "Event A", date: new Date("2026-09-01T10:00:00.000Z") },
  });
  const eventB = await db.calendarEvent.create({
    data: { businessId: businessB.id, organizationId: null, title: "Event B", date: new Date("2026-09-02T10:00:00.000Z") },
  });

  await db.template.create({
    data: { businessId: businessA.id, organizationId: null, name: "T&C A", kind: "QUOTATION_T_AND_C", content: "terms A" },
  });

  const emailRecordA = await db.emailRecord.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      to: "a@isolation.test",
      subject: "Secret A subject",
      body: "Secret A body",
      provider: "smtp",
      providerMessageId: "msg-isol-a-123",
      status: "SENT",
    },
  });

  const workerA = await db.worker.create({
    data: { businessId: businessA.id, name: "Worker A", utr: "1111111111", status: "SELF_EMPLOYED" },
  });
  const workerB = await db.worker.create({
    data: { businessId: businessB.id, name: "Worker B", utr: "2222222222", status: "SELF_EMPLOYED" },
  });

  // Job costing + PM fixtures (one job per tenant, owners as org members so
  // assignee validation has a happy path).
  await db.member.create({ data: { organizationId: orgA.id, userId: ownerA.id, role: "owner" } });
  await db.member.create({ data: { organizationId: orgB.id, userId: ownerB.id, role: "owner" } });

  const jobA = await db.jobCosting.create({
    data: { businessId: businessA.id, organizationId: orgA.id, quotationId: quoteA.id, title: "Job A" },
  });
  const jobB = await db.jobCosting.create({
    data: { businessId: businessB.id, organizationId: orgB.id, quotationId: quoteB.id, title: "Job B" },
  });

  return {
    ownerA: ownerA.id,
    ownerB: ownerB.id,
    orgA: orgA.id,
    orgB: orgB.id,
    businessA: businessA.id,
    businessB: businessB.id,
    clientA: clientA.id,
    clientB: clientB.id,
    quoteA: quoteA.id,
    quoteB: quoteB.id,
    invoiceA: invoiceA.id,
    invoiceB: invoiceB.id,
    paymentB: paymentB.id,
    eventA: eventA.id,
    eventB: eventB.id,
    emailRecordA: emailRecordA.id,
    workerA: workerA.id,
    workerB: workerB.id,
    jobA: jobA.id,
    jobB: jobB.id,
  };
}