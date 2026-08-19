import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));
vi.mock("@/server/db", () => ({ db: {} }));

import { retainUntilFor as retentionDate } from "@/lib/retention";
import { retainUntilFor } from "@/server/invoices";
import { rejectedQuotePastRetention } from "@/server/quotations";

describe("retainUntilFor — HMRC 6-year retention window", () => {
  it("runs 6 years from the issue date (tax point) when the invoice was sent", () => {
    const createdAt = new Date("2026-08-16T14:10:11.316Z");
    const issuedAt = new Date("2026-08-14T23:00:00.000Z");
    const expected = new Date("2032-08-14T23:00:00.000Z");
    expect(retainUntilFor(createdAt, issuedAt)).toEqual(expected);
  });

  it("runs 6 years from creation for drafts that were never issued", () => {
    const createdAt = new Date("2026-08-16T14:10:11.316Z");
    const expected = new Date("2032-08-16T14:10:11.316Z");
    expect(retainUntilFor(createdAt, null)).toEqual(expected);
  });

  it("keeps the issue date arithmetic even when it predates creation", () => {
    // issuedAt can precede createdAt (issue date backdated at send) — the
    // tax point wins for the retention clock, never the created timestamp.
    const createdAt = new Date("2026-08-19T11:25:32.147Z");
    const issuedAt = new Date("2026-08-18T23:00:00.000Z");
    expect(retainUntilFor(createdAt, issuedAt)).toEqual(new Date("2032-08-18T23:00:00.000Z"));
  });

  it("handles leap years without drifting (Feb 29 issue date)", () => {
    const issuedAt = new Date("2028-02-29T12:00:00.000Z");
    const createdAt = new Date("2028-02-29T12:00:00.000Z");
    // setFullYear +6 on Feb 29 2028 lands on Mar 1 2034 (2029+ are not leap).
    expect(retainUntilFor(createdAt, issuedAt)).toEqual(new Date("2034-03-01T12:00:00.000Z"));
  });
});

describe("retentionDate — shared storage-limitation helper", () => {
  it("adds calendar years without month drift (Jan 31 + 1 year)", () => {
    // setFullYear (not setMonth) so long months never drift into March.
    const base = new Date("2026-01-31T10:00:00.000Z");
    expect(retentionDate(base, 1)).toEqual(new Date("2027-01-31T10:00:00.000Z"));
  });

  it("applies the 12-month rejected-quotation window from the rejection time", () => {
    const rejectedAt = new Date("2026-08-19T14:22:01.123Z");
    expect(retentionDate(rejectedAt, 1)).toEqual(new Date("2027-08-19T14:22:01.123Z"));
  });

  it("lands Feb 29 bases on Mar 1 in non-leap target years", () => {
    const base = new Date("2028-02-29T12:00:00.000Z");
    expect(retentionDate(base, 1)).toEqual(new Date("2029-03-01T12:00:00.000Z"));
  });

  it("never mutates the base date", () => {
    const base = new Date("2026-08-19T00:00:00.000Z");
    retentionDate(base, 1);
    expect(base).toEqual(new Date("2026-08-19T00:00:00.000Z"));
  });
});

describe("rejectedQuotePastRetention — purge eligibility", () => {
  const now = new Date("2026-08-19T12:00:00.000Z");
  const past = new Date("2025-08-19T12:00:00.000Z");
  const future = new Date("2027-08-19T12:00:00.000Z");

  it("is true only for REJECTED quotations past their retainedUntil", () => {
    expect(rejectedQuotePastRetention("REJECTED", past, now)).toBe(true);
    expect(rejectedQuotePastRetention("REJECTED", now, now)).toBe(true);
  });

  it("is false while the retention window is still open", () => {
    expect(rejectedQuotePastRetention("REJECTED", future, now)).toBe(false);
  });

  it("is false for every other status, regardless of retainedUntil", () => {
    for (const status of ["DRAFT", "SENT", "ACCEPTED", "EXPIRED", "ARCHIVED"] as const) {
      expect(rejectedQuotePastRetention(status, past, now)).toBe(false);
    }
  });

  it("is false when no retention date is stamped", () => {
    expect(rejectedQuotePastRetention("REJECTED", null, now)).toBe(false);
  });
});