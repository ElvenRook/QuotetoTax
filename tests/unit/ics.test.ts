import { describe, expect, it } from "vitest";
import { icsEscape } from "@/lib/ics";

// ---------------------------------------------------------------------------
// IV-05 — ICS TEXT escaping: normalise CR/CRLF first so no raw line break can
// inject extra iCalendar content, then escape \ ; , and fold \n.
// ---------------------------------------------------------------------------

describe("icsEscape (IV-05)", () => {
  it("escapes backslash, semicolon and comma", () => {
    expect(icsEscape("a\\b;c,d")).toBe("a\\\\b\\;c\\,d");
  });

  it("converts LF newlines to the literal \\n sequence", () => {
    expect(icsEscape("line1\nline2")).toBe("line1\\nline2");
  });

  it("normalises CR and CRLF — never emits a raw CR", () => {
    expect(icsEscape("a\rb")).toBe("a\\nb");
    expect(icsEscape("a\r\nb")).toBe("a\\nb");
    expect(icsEscape("a\rb")).not.toContain("\r");
    expect(icsEscape("a\r\nb")).not.toContain("\r");
  });

  it("normalises mixed line endings with special characters", () => {
    expect(icsEscape("x;y\r\nz")).toBe("x\\;y\\nz");
    // ICS is not CSV — no formula prefixing, just line-break normalisation
    expect(icsEscape("=cmd\rz")).toBe("=cmd\\nz");
  });

  it("leaves plain text unchanged", () => {
    expect(icsEscape("Just a title")).toBe("Just a title");
    expect(icsEscape("")).toBe("");
  });
});
