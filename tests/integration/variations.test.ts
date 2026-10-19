// Job variations (PM-3) integration suite.
//
// Proves the full change-order lifecycle against a throwaway Postgres schema:
// DRAFT → send → owner in-person / share-token approval appends exactly ONE
// line item, bumps the quotation revision with a QuotationRevision snapshot,
// and recomputes totals through the integer calc engine — while declines,
// revokes, races and cross-tenant calls move nothing. DATABASE_URL +
// WEBHOOK_SECRET are overridden BEFORE any app module is imported (modules
// are only loaded via dynamic imports below).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { IsolationFixtures } from "./helpers/seed";
import { createPgTestDb } from "../helpers/test-db";

const testDb = createPgTestDb("variations");
process.env.WEBHOOK_SECRET = "variations-test-webhook-secret";

type AppDb = PrismaClient;

let db: AppDb;
let variations: Module<typeof import("@/server/variations")>;
let sharesCore: Module<typeof import("@/server/shares-core")>;
let quotations: Module<typeof import("@/server/quotations")>;
let quotesTypes: Module<typeof import("@/server/quotations-types")>;
let seed: Module<typeof import("./helpers/seed")>;
let fixtures: IsolationFixtures;

type Module<T> = T;

let B: string; // business A
let BOB: string; // business B
let jobA: string;
let jobB: string;
let ownerA: string;
let ownerB: string;
let quoteA: string;

async function rejectsWith(p: Promise<unknown>, status: number): Promise<void> {
  await expect(p).rejects.toMatchObject({ status });
}

async function quoteRow() {
  return db.quotation.findUniqueOrThrow({ where: { id: quoteA } });
}

async function lineCount(): Promise<number> {
  return db.quotationLineItem.count({ where: { quotationId: quoteA } });
}

async function revisionCount(): Promise<number> {
  return db.quotationRevision.count({ where: { quotationId: quoteA } });
}

async function latestVariationDto(id: string) {
  const list = await variations.listVariations(B, jobA);
  return list.find((v) => v.id === id);
}

// Reference ledger across the suite (zeroed pricing config, VAT 20%):
//   baseline            £2,000.00 net → grand £2,400.00
//   v1 approved         +  £500.00    → grand £3,000.00
//   v3 declined         no change
//   v4 share-approved   +  £300.00    → grand £3,360.00
//   v6 share-declined   no change
//   v5 race-approved    +  £100.00    → grand £3,480.00

beforeAll(async () => {
  testDb.setup();

  [db, variations, sharesCore, quotations, quotesTypes, seed] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/variations"),
    import("@/server/shares-core"),
    import("@/server/quotations"),
    import("@/server/quotations-types"),
    import("./helpers/seed"),
  ]);

  fixtures = await seed.seedIsolationFixtures();
  B = fixtures.businessA;
  BOB = fixtures.businessB;
  jobA = fixtures.jobA;
  jobB = fixtures.jobB;
  ownerA = fixtures.ownerA;
  ownerB = fixtures.ownerB;
  quoteA = fixtures.quoteA;

  // Deterministic pricing config: VAT 20%, no markups/overhead/profit/
  // contingency/discount, so every projected figure below is hand-computable.
  await db.quotation.update({
    where: { id: quoteA },
    data: {
      vatRateBp: 2000,
      labourMarkupBp: 0,
      materialMarkupBp: 0,
      overheadPctBp: 0,
      profitPctBp: 0,
      contingencyPctBp: 0,
      discountType: "PERCENT",
      discountValueBp: 0,
    },
  });

  // Baseline contract line (the seed's own "Item A" has a null cost = £0).
  await db.quotationLineItem.create({
    data: {
      quotationId: quoteA,
      category: "OTHER",
      description: "Baseline works",
      quantity: 1,
      unit: "",
      unitCostPence: 200_000n,
      sortOrder: 10,
      isConfirmed: true,
    },
  });

  const row = await db.quotation.findFirstOrThrow({
    where: { id: quoteA },
    include: quotesTypes.QUOTE_INCLUDE,
  });
  await db.$transaction((tx) => quotations.applyTotals(tx, quoteA, row));
});

afterAll(async () => {
  await db.$disconnect();
  await testDb.teardown();
});

describe("job variations (PM-3)", () => {
  let v1: Awaited<ReturnType<typeof variations.createVariation>>;
  let v1Token = "";
  let v1Token2 = "";

  it("stores the baseline contract and creates a DRAFT with the +VAT projection", async () => {
    const base = await quoteRow();
    expect(Number(base.netSubtotalPence)).toBe(200_000);
    expect(Number(base.vatAmountPence)).toBe(40_000);
    expect(Number(base.grandTotalPence)).toBe(240_000);
    expect(base.revision).toBe(1);

    v1 = await variations.createVariation(B, jobA, ownerA, {
      title: "Add outdoor socket",
      description: "2 × double sockets, rear elevation",
      amountPence: 50_000,
    });

    expect(v1.status).toBe("DRAFT");
    expect(v1.amountPence).toBe(50_000);
    expect(v1.invoiceIssued).toBe(false);
    expect(v1.contractGrandTotalPence).toBe(240_000);
    expect(v1.netDeltaPence).toBe(50_000);
    expect(v1.vatDeltaPence).toBe(10_000);
    expect(v1.grandDeltaPence).toBe(60_000);
    expect(v1.beforeGrandTotalPence).toBe(240_000);
    expect(v1.afterGrandTotalPence).toBe(300_000);
    expect(v1.quotationLineItemId).toBeNull();
    expect(v1.revisionNumber).toBeNull();

    expect(await db.jobActivity.count({ where: { jobId: jobA, type: "VARIATION_CREATED" } })).toBe(1);
  });

  it("404s every cross-tenant read and write", async () => {
    await rejectsWith(variations.listVariations(BOB, jobA), 404);
    await rejectsWith(variations.listVariations(B, jobB), 404);
    await rejectsWith(
      variations.createVariation(BOB, jobA, ownerB, { title: "x", amountPence: 1 }),
      404,
    );
    await rejectsWith(
      variations.createVariation(B, jobB, ownerB, { title: "x", amountPence: 1 }),
      404,
    );
    await rejectsWith(variations.updateVariation(BOB, v1.id, { title: "x" }), 404);
    await rejectsWith(variations.deleteVariation(BOB, v1.id), 404);
    await rejectsWith(variations.sendVariation(BOB, v1.id, ownerB), 404);
    await rejectsWith(variations.revokeVariation(BOB, v1.id), 404);
    await rejectsWith(
      variations.approveVariation(BOB, v1.id, { name: "Eve" }, { source: "owner", actorId: ownerB }),
      404,
    );
    await rejectsWith(
      variations.declineVariation(BOB, v1.id, {}, { source: "owner", actorId: ownerB }),
      404,
    );

    // …and the untouched variation still sits in DRAFT.
    expect((await latestVariationDto(v1.id))?.status).toBe("DRAFT");
  });

  it("sends DRAFT → SENT with a 30-day link; revoke kills the token", async () => {
    const sent = await variations.sendVariation(B, v1.id, ownerA);
    expect(sent.url).toContain("/s/");
    expect(sent.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(sent.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 31 * 86_400_000);

    const link = await db.shareLink.findFirst({ where: { variationId: v1.id, revokedAt: null } });
    expect(link).not.toBeNull();
    expect(link!.documentType).toBe("VARIATION");
    expect(sent.url.endsWith(link!.token)).toBe(true);
    v1Token = link!.token;

    const resolved = await sharesCore.getShareLink(v1Token);
    expect(resolved.variationId).toBe(v1.id);

    const dto = await latestVariationDto(v1.id);
    expect(dto?.status).toBe("SENT");
    expect(dto?.sentAt).not.toBeNull();

    expect(await db.jobActivity.count({ where: { jobId: jobA, type: "VARIATION_SENT" } })).toBe(1);

    await variations.revokeVariation(B, v1.id);
    await rejectsWith(sharesCore.getShareLink(v1Token), 404);

    const revokedLink = await db.shareLink.findUnique({ where: { token: v1Token } });
    expect(revokedLink!.revokedAt).not.toBeNull();

    const after = await latestVariationDto(v1.id);
    expect(after?.status).toBe("DRAFT");
    expect(after?.sentAt).toBeNull();
  });

  it("re-sends after revoke with a fresh working token", async () => {
    const resent = await variations.sendVariation(B, v1.id, ownerA);
    const link = await db.shareLink.findFirst({
      where: { variationId: v1.id, revokedAt: null, token: { not: v1Token } },
    });
    expect(link).not.toBeNull();
    v1Token2 = link!.token;
    expect(resent.url.endsWith(v1Token2)).toBe(true);

    const resolved = await sharesCore.getShareLink(v1Token2);
    expect(resolved.documentType).toBe("VARIATION");
    expect((await latestVariationDto(v1.id))?.status).toBe("SENT");
  });

  it("owner approval appends ONE line, snapshots a revision and recomputes totals", async () => {
    const before = await quoteRow();
    const beforeLines = await lineCount();
    const beforeRevs = await revisionCount();

    const res = await variations.approveVariation(
      B,
      v1.id,
      { name: "Jane Doe", ipAddress: "127.0.0.1", userAgent: "vitest" },
      { source: "owner", actorId: ownerA },
    );
    expect(res.status).toBe("APPROVED");
    expect(res.grandDeltaPence).toBe(60_000);
    expect(res.contractGrandTotalPence).toBe(300_000);
    expect(res.actionedByName).toBe("Jane Doe");

    // Totals recomputed by the integer engine, in integer pence.
    const after = await quoteRow();
    expect(after.revision).toBe(before.revision + 1);
    expect(Number(after.netSubtotalPence)).toBe(250_000);
    expect(Number(after.vatAmountPence)).toBe(50_000);
    expect(Number(after.grandTotalPence)).toBe(300_000);

    // Exactly ONE appended line — the provenance prefix, qty 1, net amount.
    expect(await lineCount()).toBe(beforeLines + 1);
    const line = await db.quotationLineItem.findFirstOrThrow({
      where: { quotationId: quoteA, description: "Variation: Add outdoor socket" },
    });
    expect(line.category).toBe("OTHER");
    expect(line.quantity).toBe(1);
    expect(line.isConfirmed).toBe(true);
    expect(line.isManual).toBe(true);
    expect(line.markupBp).toBeNull();
    expect(Number(line.unitCostPence)).toBe(50_000);

    // Revision snapshot carries the before figures + the projected delta.
    expect(await revisionCount()).toBe(beforeRevs + 1);
    const snap = await db.quotationRevision.findFirstOrThrow({
      where: { quotationId: quoteA, revisionNumber: before.revision },
    });
    expect(snap.createdById).toBe(ownerA);
    const data = JSON.parse(snap.dataJson);
    expect(data.kind).toBe("variation");
    expect(data.variationId).toBe(v1.id);
    expect(data.before.grandTotalPence).toBe(240_000);
    expect(data.projected.grandDeltaPence).toBe(60_000);
    expect(data.projected.afterGrandTotalPence).toBe(300_000);
    expect(data.source).toBe("owner");

    // Variation carries the audit trail back-pointers + e-sign capture.
    const row = await db.jobVariation.findUniqueOrThrow({ where: { id: v1.id } });
    expect(row.status).toBe("APPROVED");
    expect(row.acceptedByName).toBe("Jane Doe");
    expect(row.acceptedByIp).toBe("127.0.0.1");
    expect(row.acceptedByUa).toBe("vitest");
    expect(row.acceptedAt).not.toBeNull();
    expect(row.quotationLineItemId).toBe(line.id);
    expect(row.revisionNumber).toBe(before.revision);

    expect(await db.jobActivity.count({ where: { jobId: jobA, type: "VARIATION_APPROVED" } })).toBe(1);

    // List projection for an APPROVED variation excludes its own line —
    // still shows the same +£600 the customer agreed to, now as history.
    const dto = await latestVariationDto(v1.id);
    expect(dto?.status).toBe("APPROVED");
    expect(dto?.beforeGrandTotalPence).toBe(240_000);
    expect(dto?.afterGrandTotalPence).toBe(300_000);
    expect(dto?.grandDeltaPence).toBe(60_000);
    expect(dto?.contractGrandTotalPence).toBe(300_000);
    expect(dto?.quotationLineItemId).toBe(line.id);
  });

  it("refuses further actions once approved — 409 for action, 400 for missing name", async () => {
    await rejectsWith(
      variations.approveVariation(B, v1.id, { name: "Jane Doe" }, { source: "owner", actorId: ownerA }),
      409,
    );
    await rejectsWith(
      variations.declineVariation(B, v1.id, {}, { source: "owner", actorId: ownerA }),
      409,
    );
    await rejectsWith(variations.sendVariation(B, v1.id, ownerA), 409);
    await rejectsWith(variations.revokeVariation(B, v1.id), 409);
    await rejectsWith(variations.updateVariation(B, v1.id, { title: "x" }), 409);
    await rejectsWith(variations.deleteVariation(B, v1.id), 409);

    // Name gate runs before anything else.
    await rejectsWith(
      variations.approveVariation(B, v1.id, { name: "   " }, { source: "owner", actorId: ownerA }),
      400,
    );

    // Nothing above moved the money.
    const quote = await quoteRow();
    expect(Number(quote.grandTotalPence)).toBe(300_000);
    expect(quote.revision).toBe(2);
  });

  it("keeps a fresh DRAFT editable and deletable", async () => {
    const v2 = await variations.createVariation(B, jobA, ownerA, {
      title: "Extra socket run",
      amountPence: 10_000,
    });
    const patched = await variations.updateVariation(B, v2.id, {
      title: "Extra socket run (revised)",
      amountPence: 12_000,
    });
    expect(patched.title).toBe("Extra socket run (revised)");
    expect(patched.amountPence).toBe(12_000);

    await variations.deleteVariation(B, v2.id);
    expect(await db.jobVariation.findUnique({ where: { id: v2.id } })).toBeNull();
    // Drafts never touched money.
    const quote = await quoteRow();
    expect(Number(quote.grandTotalPence)).toBe(300_000);
    expect(quote.revision).toBe(2);
  });

  it("declining leaves the quotation completely untouched", async () => {
    const before = await quoteRow();
    const beforeLines = await lineCount();
    const beforeRevs = await revisionCount();

    const v3 = await variations.createVariation(B, jobA, ownerA, {
      title: "Relocate consumer unit",
      amountPence: 77_000,
    });
    await variations.sendVariation(B, v3.id, ownerA);

    const res = await variations.declineVariation(
      B,
      v3.id,
      { name: "Jane Doe", reason: "Too expensive", ipAddress: "127.0.0.1" },
      { source: "owner", actorId: ownerA },
    );
    expect(res.status).toBe("DECLINED");
    expect(res.actionedByName).toBe("Jane Doe");
    // Projection still reports the would-be delta…
    expect(res.grandDeltaPence).toBe(92_400);
    // …but the contract is exactly where it was.
    expect(res.contractGrandTotalPence).toBe(300_000);

    const after = await quoteRow();
    expect(after.revision).toBe(before.revision);
    expect(Number(after.grandTotalPence)).toBe(300_000);
    expect(Number(after.netSubtotalPence)).toBe(250_000);
    expect(await lineCount()).toBe(beforeLines);
    expect(await revisionCount()).toBe(beforeRevs);

    const row = await db.jobVariation.findUniqueOrThrow({ where: { id: v3.id } });
    expect(row.status).toBe("DECLINED");
    expect(row.declinedAt).not.toBeNull();
    expect(row.declineReason).toBe("Too expensive");
    expect(row.acceptedByName).toBe("Jane Doe");
    expect(row.quotationLineItemId).toBeNull();
    expect(row.revisionNumber).toBeNull();

    expect(await db.jobActivity.count({ where: { jobId: jobA, type: "VARIATION_DECLINED" } })).toBe(1);

    // A DECLINED variation keeps showing what was refused.
    const dto = await latestVariationDto(v3.id);
    expect(dto?.grandDeltaPence).toBe(92_400);
    expect(dto?.status).toBe("DECLINED");
  });

  it("approves through the share token with typed-name e-sign", async () => {
    const before = await quoteRow();

    const v4 = await variations.createVariation(B, jobA, ownerA, {
      title: "Add outdoor tap",
      amountPence: 30_000,
    });
    await variations.sendVariation(B, v4.id, ownerA);
    const link = await db.shareLink.findFirst({ where: { variationId: v4.id, revokedAt: null } });
    const token = link!.token;

    const res = await variations.acceptVariationViaShare(token, {
      name: "Customer Bob",
      ipAddress: "203.0.113.9",
      userAgent: "vitest-browser",
    });
    expect(res.status).toBe("APPROVED");
    expect(res.grandDeltaPence).toBe(36_000);
    expect(res.contractGrandTotalPence).toBe(336_000);

    const after = await quoteRow();
    expect(after.revision).toBe(before.revision + 1);
    expect(Number(after.netSubtotalPence)).toBe(280_000);
    expect(Number(after.vatAmountPence)).toBe(56_000);
    expect(Number(after.grandTotalPence)).toBe(336_000);

    // The link records who accepted, from where — the customer e-sign trail.
    const stamped = await db.shareLink.findUniqueOrThrow({ where: { token } });
    expect(stamped.acceptedAt).not.toBeNull();
    expect(stamped.acceptedByName).toBe("Customer Bob");
    expect(stamped.acceptedByIp).toBe("203.0.113.9");

    const row = await db.jobVariation.findUniqueOrThrow({ where: { id: v4.id } });
    expect(row.status).toBe("APPROVED");
    expect(row.acceptedByName).toBe("Customer Bob");
    expect(row.acceptedByUa).toBe("vitest-browser");
    expect(row.quotationLineItemId).not.toBeNull();
    // No session actor on the share path → revision attributed to the owner.
    expect(row.revisionNumber).toBe(before.revision);

    const snap = await db.quotationRevision.findFirstOrThrow({
      where: { quotationId: quoteA, revisionNumber: before.revision },
    });
    expect(JSON.parse(snap.dataJson).source).toBe("share");
    expect(snap.createdById).toBe(fixtures.ownerA);

    // Acting twice on the same token is refused (variation already actioned).
    await rejectsWith(
      variations.acceptVariationViaShare(token, { name: "Customer Bob" }),
      409,
    );
  });

  it("refuses a non-variation token on the variation endpoints", async () => {
    const quoteShare = await sharesCore.createShareLink(B, { quotationId: quoteA });
    await rejectsWith(
      variations.acceptVariationViaShare(quoteShare.token, { name: "x" }),
      400,
    );
    await rejectsWith(variations.declineVariationViaShare(quoteShare.token, {}), 400);
  });

  it("declines through the share token without moving money", async () => {
    const before = await quoteRow();
    const beforeLines = await lineCount();

    const v6 = await variations.createVariation(B, jobA, ownerA, {
      title: "Upgrade to brushed steel",
      amountPence: 45_000,
    });
    await variations.sendVariation(B, v6.id, ownerA);
    const link = await db.shareLink.findFirst({ where: { variationId: v6.id, revokedAt: null } });

    const res = await variations.declineVariationViaShare(link!.token, {
      name: "Customer Carol",
      reason: "Not now",
      ipAddress: "203.0.113.10",
    });
    expect(res.status).toBe("DECLINED");
    expect(res.contractGrandTotalPence).toBe(336_000);

    const after = await quoteRow();
    expect(after.revision).toBe(before.revision);
    expect(Number(after.grandTotalPence)).toBe(336_000);
    expect(await lineCount()).toBe(beforeLines);

    const stamped = await db.shareLink.findUniqueOrThrow({ where: { id: link!.id } });
    expect(stamped.declinedAt).not.toBeNull();
    expect(stamped.declineReason).toBe("Not now");
    expect(stamped.acceptedByName).toBe("Customer Carol");

    const row = await db.jobVariation.findUniqueOrThrow({ where: { id: v6.id } });
    expect(row.status).toBe("DECLINED");
    expect(row.declineReason).toBe("Not now");
    expect(row.quotationLineItemId).toBeNull();
  });

  it("lets exactly one of two concurrent approvals win — one line, one revision", async () => {
    const v5 = await variations.createVariation(B, jobA, ownerA, {
      title: "Race test variation",
      amountPence: 10_000,
    });
    await variations.sendVariation(B, v5.id, ownerA);
    const before = await quoteRow();

    const [r1, r2] = await Promise.allSettled([
      variations.approveVariation(B, v5.id, { name: "Approver One" }, { source: "owner", actorId: ownerA }),
      variations.approveVariation(B, v5.id, { name: "Approver Two" }, { source: "owner", actorId: ownerA }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ reason: { status: 409 } });

    // Exactly one appended line and exactly one revision consumed.
    expect(
      await db.quotationLineItem.count({
        where: { quotationId: quoteA, description: "Variation: Race test variation" },
      }),
    ).toBe(1);
    const after = await quoteRow();
    expect(after.revision).toBe(before.revision + 1);
    expect(Number(after.grandTotalPence)).toBe(348_000);
    expect(Number(after.netSubtotalPence)).toBe(290_000);

    const row = await db.jobVariation.findUniqueOrThrow({ where: { id: v5.id } });
    expect(row.status).toBe("APPROVED");
    expect(row.quotationLineItemId).not.toBeNull();

    // The loser recorded nothing: one activity row, one snapshot.
    expect(await db.jobActivity.count({ where: { jobId: jobA, type: "VARIATION_APPROVED" } })).toBe(3);
    expect(
      await db.quotationRevision.count({ where: { quotationId: quoteA, revisionNumber: before.revision } }),
    ).toBe(1);
  });
});
