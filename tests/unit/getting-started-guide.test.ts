import { describe, it, expect } from "vitest";
import { markdownSlug, parseGuideToc } from "@/lib/markdown-slug";
import { getGettingStartedGuide } from "@/server/guide";

describe("getting-started guide source (docs/getting-started.md)", () => {
  it("loads the guide file with the core journey sections", async () => {
    const md = await getGettingStartedGuide();
    expect(md.length).toBeGreaterThan(10000);
    // Blueprint-mandated core journey must stay documented
    expect(md).toContain("The Simple QuotetoTax Journey");
    expect(md).toContain("Create Your First Quote");
    expect(md).toContain("The Golden Rule of Invoices");
    expect(md).toContain("The Five Things to Remember");
  });

  it("parses all 54 numbered sections into unique TOC anchors", async () => {
    const md = await getGettingStartedGuide();
    const toc = parseGuideToc(md);
    expect(toc).toHaveLength(54);
    expect(toc[0]).toEqual({ id: "before-you-start", title: "1. Before You Start" });
    expect(toc[53]).toEqual({ id: "one-last-thing", title: "54. One Last Thing" });
    const ids = toc.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("markdownSlug", () => {
  it("strips bold markers, escaped punctuation and section numbers", () => {
    expect(markdownSlug("**9\\. The Simple QuotetoTax Journey**")).toBe("the-simple-quotetotax-journey");
    expect(markdownSlug("1. Before You Start")).toBe("before-you-start");
    expect(markdownSlug("**QuotetoTax**")).toBe("quotetotax");
    expect(markdownSlug("What Do All These Words Mean?")).toBe("what-do-all-these-words-mean");
  });

  it("is stable for identical input (TOC ↔ heading id match)", () => {
    const raw = "53\\. If You're Completely New to Business Software";
    expect(markdownSlug(raw)).toBe(markdownSlug(raw.replace("\\", "")));
  });
});

describe("parseGuideToc", () => {
  it("ignores non-numbered headings and sub-headings", () => {
    const toc = parseGuideToc(
      ["# **QuotetoTax**", "## Sub", "# **1\\. First**", "### Deep", "# **2\\. Second**"].join("\n"),
    );
    expect(toc.map((t) => t.id)).toEqual(["first", "second"]);
  });
});
