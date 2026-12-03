import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEGAL_DOCS, LEGAL_PLACEHOLDER_SLUGS, LEGAL_DOC_SLUGS } from "@/lib/legal-docs";

/**
 * Registry/content guard for the public legal suite. Every published document
 * must have a real page and a markdown body, and no unfinished placeholder
 * markers may reach a published page.
 */

const ROOT = process.cwd();
const CONTENT_DIR = path.join(ROOT, "src", "content", "legal");
const PUBLISHED_CONTENT = [
  "terms",
  "privacy",
  "accessibility",
  "dpa",
  "governance",
  "security",
  "incident-response",
  "breach",
] as const;

function pagePathFor(href: string): string {
  const segments = href.split("/").filter(Boolean);
  return path.join(ROOT, "src", "app", ...segments, "page.tsx");
}

describe("legal document registry", () => {
  it("has unique slugs and unique hrefs", () => {
    expect(new Set(LEGAL_DOC_SLUGS).size).toBe(LEGAL_DOCS.length);
    const hrefs = LEGAL_DOCS.filter((d) => d.published).map((d) => d.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("gives every published document a route that exists", () => {
    for (const doc of LEGAL_DOCS.filter((d) => d.published)) {
      expect(doc.href, `${doc.slug} is published but has no href`).toBeTruthy();
      const file = pagePathFor(doc.href!);
      expect(fs.existsSync(file), `missing page for ${doc.slug}: ${file}`).toBe(true);
    }
  });

  it("excludes published documents from the placeholder route", () => {
    for (const doc of LEGAL_DOCS.filter((d) => d.published)) {
      expect(LEGAL_PLACEHOLDER_SLUGS).not.toContain(doc.slug);
    }
  });

  it("publishes the DPA and governance documents", () => {
    const dpa = LEGAL_DOCS.find((d) => d.slug === "dpa");
    const governance = LEGAL_DOCS.find((d) => d.slug === "governance");
    expect(dpa?.published).toBe(true);
    expect(dpa?.href).toBe("/legal/dpa");
    expect(governance?.published).toBe(true);
    expect(governance?.href).toBe("/legal/governance");
  });

  it("publishes the security, incident-response and breach procedures", () => {
    for (const [slug, href] of [
      ["security", "/legal/security"],
      ["incident-response", "/legal/incident-response"],
      ["breach", "/legal/breach"],
    ] as const) {
      const doc = LEGAL_DOCS.find((d) => d.slug === slug);
      expect(doc?.published, `${slug} is still a placeholder`).toBe(true);
      expect(doc?.href).toBe(href);
    }
  });
});

describe("legal content", () => {
  it("has a markdown body for every published document", () => {
    for (const slug of PUBLISHED_CONTENT) {
      const file = path.join(CONTENT_DIR, `${slug}.md`);
      expect(fs.existsSync(file), `missing ${file}`).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(1_000);
    }
  });

  it("contains no unfinished authoring placeholders", () => {
    for (const slug of PUBLISHED_CONTENT) {
      const text = fs.readFileSync(path.join(CONTENT_DIR, `${slug}.md`), "utf8");
      expect(text, slug).not.toMatch(/\[INSERT/i);
      expect(text, slug).not.toMatch(/TODO/i);
      expect(text, slug).not.toMatch(/\{Trading name\}|\{Contact email\}/);
      expect(text, slug).not.toMatch(/\[LIABILITY FLOOR\]|\[FREE PLAN CAP\]|\[LEGAL NOTICE POSTAL ADDRESS\]/);
      expect(text, slug).not.toMatch(/\bN\/A\b/);
    }
  });

  it("keeps the terms linked to the incorporated policies", () => {
    const terms = fs.readFileSync(path.join(CONTENT_DIR, "terms.md"), "utf8");
    expect(terms).toMatch(/\]\(\/privacy\)/);
    expect(terms).toMatch(/\]\(\/cookies\)/);
    expect(terms).toMatch(/\]\(\/legal\/dpa\)/);
    expect(terms).toMatch(/\]\(\/legal\/security\)/);
    expect(terms).toMatch(/\{\{SUPPORT_EMAIL\}\}/);
  });

  it("describes the app's actual MFA and retention rules", () => {
    const terms = fs.readFileSync(path.join(CONTENT_DIR, "terms.md"), "utf8");
    expect(terms).toMatch(/MFA is mandatory/i);
    expect(terms).toMatch(/passkey/i);
    expect(terms).toMatch(/6 years from the invoice issue date/);
    expect(terms).toMatch(/12 months from rejection/);
    expect(terms).toMatch(/30 days from creation/);
    expect(terms).toMatch(/within a reasonable period/);
    // No subscription billing ships today — the terms must not invent one.
    expect(terms).toMatch(/currently provided free of charge/i);
  });

  it("keeps the privacy policy linked to the cookie inventory", () => {
    const privacy = fs.readFileSync(path.join(CONTENT_DIR, "privacy.md"), "utf8");
    expect(privacy).toMatch(/\]\(\/cookies\)/);
    expect(privacy).toMatch(/\]\(\/legal\/dpa\)/);
  });

  it("cross-links the security, incident and breach procedures", () => {
    const security = fs.readFileSync(path.join(CONTENT_DIR, "security.md"), "utf8");
    const incident = fs.readFileSync(path.join(CONTENT_DIR, "incident-response.md"), "utf8");
    const breach = fs.readFileSync(path.join(CONTENT_DIR, "breach.md"), "utf8");

    expect(security).toMatch(/\]\(\/legal\/incident-response\)/);
    expect(security).toMatch(/\]\(\/legal\/breach\)/);
    expect(incident).toMatch(/\]\(\/legal\/breach\)/);
    expect(breach).toMatch(/\]\(\/legal\/incident-response\)/);
    expect(breach).toMatch(/\]\(\/legal\/security\)/);
    for (const text of [security, incident, breach]) {
      expect(text).toMatch(/\]\(\/privacy\)/);
      expect(text).toMatch(/\{\{SUPPORT_EMAIL\}\}/);
    }
  });

  it("states the UK GDPR breach duties without implying compliance", () => {
    const breach = fs.readFileSync(path.join(CONTENT_DIR, "breach.md"), "utf8");
    expect(breach).toMatch(/72 hours/);
    expect(breach).toMatch(/Information Commissioner/);
    expect(breach).toMatch(/Articles? 33/);
    expect(breach).toMatch(/without undue delay/);
    expect(breach).toMatch(/without making a|does not by itself establish compliance/);
  });
});
