/**
 * Convert markdown text to plain text suitable for PDF rendering.
 * @react-pdf/renderer's <Text> only supports plain text, so we strip markdown
 * formatting while preserving structure (headings, lists, line breaks).
 */
export function markdownToPdfText(md: string): string {
  if (!md) return "";

  const lines = md.split("\n");
  const result: string[] = [];
  let listCounter = 0;

  for (const line of lines) {
    const trimmed = line.trimEnd();

    // Blank lines → preserve as empty line
    if (trimmed === "") {
      result.push("");
      listCounter = 0;
      continue;
    }

    // Headings: ### → uppercase, ## → uppercase, # → uppercase bold-ish
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      if (level <= 2) {
        result.push(text.toUpperCase());
      } else {
        result.push(text);
      }
      listCounter = 0;
      continue;
    }

    // Unordered list items: - or *
    const bulletMatch = trimmed.match(/^\s*[-*+]\s+(.*)/);
    if (bulletMatch) {
      result.push(`• ${stripInlineMarkdown(bulletMatch[1])}`);
      listCounter = 0;
      continue;
    }

    // Ordered list items: 1. 2. etc.
    const orderedMatch = trimmed.match(/^\s*\d+\.\s+(.*)/);
    if (orderedMatch) {
      listCounter++;
      result.push(`${listCounter}. ${stripInlineMarkdown(orderedMatch[1])}`);
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}\s*$/.test(trimmed)) {
      result.push("—");
      listCounter = 0;
      continue;
    }

    // Blockquote
    const quoteMatch = trimmed.match(/^>\s*(.*)/);
    if (quoteMatch) {
      result.push(`  ${stripInlineMarkdown(quoteMatch[1])}`);
      listCounter = 0;
      continue;
    }

    // Regular paragraph
    result.push(stripInlineMarkdown(trimmed));
  }

  return result.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Strip inline markdown formatting: **bold**, *italic*, `code`, [text](url)
 */
function stripInlineMarkdown(text: string): string {
  let result = text;
  // Remove bold **text** or __text__
  result = result.replace(/\*\*(.+?)\*\*/g, "$1");
  result = result.replace(/__(.+?)__/g, "$1");
  // Remove italic *text* or _text_ (careful not to match * in the middle of words)
  result = result.replace(/\*(.+?)\*/g, "$1");
  result = result.replace(/_(.+?)_/g, "$1");
  // Remove inline code `text`
  result = result.replace(/`(.+?)`/g, "$1");
  // Convert [text](url) → text (url)
  result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
  // Remove images ![alt](url) → alt
  result = result.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");
  return result;
}
