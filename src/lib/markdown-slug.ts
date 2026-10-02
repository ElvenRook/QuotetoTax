/**
 * Heading slug for in-page markdown anchors (guide TOC jump links).
 * Unescapes markdown punctuation (`1\.` → `1.`), strips bold markers and a
 * leading "N. " section number so "# **9\. The Simple QuotetoTax Journey**"
 * → "the-simple-quotetotax-journey".
 */
export function markdownSlug(text: string): string {
  return text
    .replace(/\\([.?])/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^\d+\.\s+/, "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
}

export interface TocEntry {
  id: string;
  title: string;
}

/** Extract top-level "# **N. Title**" entries from markdown into TOC rows. */
export function parseGuideToc(markdown: string): TocEntry[] {
  const entries: TocEntry[] = [];
  for (const line of markdown.split("\n")) {
    const m = /^#\s+(.+)$/.exec(line.trim());
    if (!m) continue;
    const title = m[1].replace(/\\([.?])/g, "$1").replace(/\*\*/g, "").trim();
    if (!/^\d+\.\s+/.test(title)) continue;
    entries.push({ id: markdownSlug(title), title });
  }
  return entries;
}
