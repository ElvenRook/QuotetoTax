import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  hashContent,
  extractContentPayload,
  currentTaxYearKey,
  parseTaxRateYears,
  taxYearWarning,
  diffSnapshots,
  renderDigest,
  renderSourceFailure,
} from "../../scripts/hmrc-watch/check.mjs";

describe("hmrc-watch hashContent", () => {
  it("is a stable sha256 hex digest", () => {
    expect(hashContent("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashContent("abc")).toBe(hashContent("abc"));
    expect(hashContent("abc")).not.toBe(hashContent("abd"));
    expect(hashContent("")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("hmrc-watch extractContentPayload", () => {
  it("hashes details.body for answer pages", () => {
    const result = extractContentPayload({ details: { body: "VAT is 20%" } });
    expect(result).toEqual({ payload: "VAT is 20%", hashMode: "details.body" });
  });

  it("falls back to details.parts for guide pages", () => {
    const doc = {
      details: {
        parts: [
          { slug: "a", title: "A", body: "<p>one</p>" },
          { slug: "b", title: "B", body: "<p>two</p>" },
        ],
      },
    };
    const result = extractContentPayload(doc);
    expect(result).not.toBeNull();
    expect(result!.hashMode).toBe("details.parts");
    expect(result!.payload).toContain("<p>one</p>");
    expect(result!.payload).toContain("B");
    expect(hashContent(result!.payload)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("part payloads are order- and title-sensitive", () => {
    const base = {
      details: { parts: [{ slug: "a", title: "A", body: "<p>one</p>" }] },
    };
    const renamed = {
      details: { parts: [{ slug: "a", title: "Renamed", body: "<p>one</p>" }] },
    };
    const reordered = {
      details: {
        parts: [
          { slug: "a", title: "A", body: "<p>one</p>" },
          { slug: "b", title: "B", body: "<p>two</p>" },
        ],
      },
    };
    expect(extractContentPayload(base)!.payload).not.toBe(
      extractContentPayload(renamed)!.payload,
    );
    expect(extractContentPayload(base)!.payload).not.toBe(
      extractContentPayload(reordered)!.payload,
    );
  });

  it("returns null when content is missing (page moved / schema change)", () => {
    expect(extractContentPayload(null)).toBeNull();
    expect(extractContentPayload({})).toBeNull();
    expect(extractContentPayload({ details: {} })).toBeNull();
    expect(extractContentPayload({ details: { body: "" } })).toBeNull();
    expect(extractContentPayload({ details: { parts: [] } })).toBeNull();
    expect(extractContentPayload({ details: { parts: [{ slug: "a" }] } })).toBeNull();
  });
});

describe("hmrc-watch currentTaxYearKey", () => {
  it("uses the 6 Apr – 5 Apr boundary", () => {
    expect(currentTaxYearKey(new Date(2026, 3, 6))).toBe(2027); // 6 Apr 2026 → 2026/27
    expect(currentTaxYearKey(new Date(2026, 3, 5))).toBe(2026); // 5 Apr 2026 → 2025/26
    expect(currentTaxYearKey(new Date(2026, 9, 5))).toBe(2027); // Oct 2026 → 2026/27
    expect(currentTaxYearKey(new Date(2027, 0, 15))).toBe(2027); // Jan 2027 → 2026/27
    expect(currentTaxYearKey(new Date(2027, 2, 31))).toBe(2027); // 31 Mar 2027 → 2026/27
    expect(currentTaxYearKey(new Date(2027, 3, 6))).toBe(2028); // 6 Apr 2027 → 2027/28
  });
});

describe("hmrc-watch parseTaxRateYears", () => {
  it("extracts two-space numeric keys from a TAX_RATES map", () => {
    const sample = [
      "const TAX_RATES: Record<number, TaxYearRates> = {",
      "  // 2026/27",
      "  2027: {",
      "    personalAllowance: 12_570 * 100,",
      "    studentLoanPlan1: { rate: 9, threshold: 27_285 * 100 },",
      "  },",
      "  2026: {",
      "    personalAllowance: 12_570 * 100,",
      "  },",
      "};",
      "export function getTaxRates(taxYear: number) {}",
      "const OTHER: Record<number, number> = {",
      "  1999: 1,",
      "};",
    ].join("\n");
    expect(parseTaxRateYears(sample)).toEqual([2026, 2027]);
  });

  it("returns [] when the TAX_RATES declaration is missing", () => {
    expect(parseTaxRateYears("const x = 1;")).toEqual([]);
    expect(parseTaxRateYears("")).toEqual([]);
  });

  it("reads the real self-assessment.ts and covers the current year", () => {
    const text = readFileSync(join(process.cwd(), "src/server/self-assessment.ts"), "utf8");
    const years = parseTaxRateYears(text);
    expect(years.length).toBeGreaterThanOrEqual(6);
    expect(years).toContain(2027); // 2026/27
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });
});

describe("hmrc-watch taxYearWarning", () => {
  const oct2026 = new Date(2026, 9, 5);

  it("returns null when the current tax year is covered", () => {
    expect(taxYearWarning([2026, 2027], oct2026)).toBeNull();
    expect(taxYearWarning([2027], oct2026)).toBeNull();
  });

  it("warns when the current tax year key is missing (silent fallback risk)", () => {
    const warning = taxYearWarning([2025, 2026], oct2026);
    expect(warning).not.toBeNull();
    expect(warning).toContain("2026/27");
    expect(warning).toContain("`2027`");
    expect(warning).toContain("getTaxRates()");
    expect(warning).toContain("reuse the latest known year (2026)");
  });

  it("warns loudly when TAX_RATES could not be parsed at all", () => {
    const warning = taxYearWarning([], oct2026);
    expect(warning).not.toBeNull();
    expect(warning).toContain("Could not parse");
  });

  it("stays silent after 6 Apr when the new year is already added", () => {
    expect(taxYearWarning([2027, 2028], new Date(2027, 3, 6))).toBeNull();
    expect(taxYearWarning([2027], new Date(2027, 3, 6))).toContain("2027/28");
  });
});

describe("hmrc-watch diffSnapshots", () => {
  const oldSnapshot = {
    version: 1,
    sources: {
      "vat-rates": { hash: "aaa", documentType: "answer" },
      "income-tax-rates": { hash: "bbb", documentType: "guide" },
      legacy: { hash: "ccc", documentType: "guide" },
    },
    announcements: [{ link: "/government/news/old" }],
  };

  it("reports no changes when hashes, types and announcements match", () => {
    const diff = diffSnapshots(oldSnapshot, {
      sources: {
        "vat-rates": { hash: "aaa", documentType: "answer" },
        "income-tax-rates": { hash: "bbb", documentType: "guide" },
        legacy: { hash: "ccc", documentType: "guide" },
      },
      announcements: [{ link: "/government/news/old" }],
    });
    expect(diff.changed).toEqual([]);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.newAnnouncements).toEqual([]);
  });

  it("detects content-hash changes", () => {
    const diff = diffSnapshots(oldSnapshot, {
      sources: {
        "vat-rates": { hash: "zzz", documentType: "answer" },
        "income-tax-rates": { hash: "bbb", documentType: "guide" },
        legacy: { hash: "ccc", documentType: "guide" },
      },
      announcements: [],
    });
    expect(diff.changed).toEqual(["vat-rates"]);
  });

  it("detects document_type changes even with an identical hash", () => {
    const diff = diffSnapshots(oldSnapshot, {
      sources: {
        "vat-rates": { hash: "aaa", documentType: "guide" },
        "income-tax-rates": { hash: "bbb", documentType: "guide" },
        legacy: { hash: "ccc", documentType: "guide" },
      },
      announcements: [],
    });
    expect(diff.changed).toEqual(["vat-rates"]);
  });

  it("classifies manifest additions and removals", () => {
    const diff = diffSnapshots(oldSnapshot, {
      sources: {
        "vat-rates": { hash: "aaa", documentType: "answer" },
        "income-tax-rates": { hash: "bbb", documentType: "guide" },
        "brand-new": { hash: "ddd", documentType: "guide" },
      },
      announcements: [],
    });
    expect(diff.added).toEqual(["brand-new"]);
    expect(diff.removed).toEqual(["legacy"]);
  });

  it("only reports announcements not present in the snapshot", () => {
    const diff = diffSnapshots(oldSnapshot, {
      sources: {
        "vat-rates": { hash: "aaa", documentType: "answer" },
        "income-tax-rates": { hash: "bbb", documentType: "guide" },
        legacy: { hash: "ccc", documentType: "guide" },
      },
      announcements: [
        { link: "/government/news/old" },
        { link: "/government/news/new" },
      ],
    });
    expect(diff.newAnnouncements.map((a: { link: string }) => a.link)).toEqual([
      "/government/news/new",
    ]);
  });
});

describe("hmrc-watch renderDigest", () => {
  const digest = renderDigest({
    month: "2026-10",
    generatedAt: "2026-10-05T06:30:00.000Z",
    changedSources: [
      {
        id: "income-tax-rates",
        label: "Income Tax rates and Personal Allowances",
        path: "/income-tax-rates",
        documentType: "guide",
        affected: ["src/server/self-assessment.ts:253 (TAX_RATES)"],
      },
    ],
    newAnnouncements: [
      { link: "/government/news/act-now", title: "Act now", publicTimestamp: "2026-10-01T09:00:00Z" },
    ],
    warnings: ["Current UK tax year **2027/28** is missing."],
  });

  it("includes the month, page link, mapping hints and announcement", () => {
    expect(digest).toContain("# HMRC update detected — 2026-10");
    expect(digest).toContain("https://www.gov.uk/income-tax-rates");
    expect(digest).toContain("`src/server/self-assessment.ts:253 (TAX_RATES)`");
    expect(digest).toContain("[Act now](https://www.gov.uk/government/news/act-now) — 2026-10-01");
    expect(digest).toContain("## ⚠️ Warnings");
    expect(digest).toContain("2027/28");
    expect(digest).toContain("node scripts/hmrc-watch/check.mjs --write");
    expect(digest).toContain("Issue-only");
  });
});

describe("hmrc-watch renderSourceFailure", () => {
  const body = renderSourceFailure({
    month: "2026-10",
    generatedAt: "2026-10-05T06:30:00.000Z",
    failures: [
      { id: "vat-rates", path: "/vat-rates", problem: "HTTP 404 — page moved or removed" },
      { id: "snapshot", path: "", problem: "docs/hmrc-watch/snapshot.json missing" },
    ],
    hint: "Fix sources.json and re-run.",
  });

  it("lists every failing source with a link and an action hint", () => {
    expect(body).toContain("# HMRC watcher source failure — 2026-10");
    expect(body).toContain("https://www.gov.uk/vat-rates");
    expect(body).toContain("HTTP 404");
    expect(body).toContain("`snapshot`");
    expect(body).not.toContain("https://www.gov.ukundefined");
    expect(body).toContain("Fix sources.json and re-run.");
  });
});
