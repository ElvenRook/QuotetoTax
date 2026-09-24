import { describe, expect, it } from "vitest";
import { csvEscape } from "@/lib/csv";

// ---------------------------------------------------------------------------
// IV-01 — CSV formula injection: a cell starting with =, +, -, @, tab or CR
// executes as a formula when the CSV is opened in a spreadsheet app. csvEscape
// prefixes such cells with ' unless they parse as plain numbers.
// ---------------------------------------------------------------------------

describe("csvEscape — formula injection (IV-01)", () => {
  it("neutralises = formulas", () => {
    expect(csvEscape("=1+1")).toBe("'=1+1");
    expect(csvEscape("=cmd|'/c calc'!A0")).toBe("'=cmd|'/c calc'!A0");
    expect(csvEscape('=HYPERLINK("http://evil","click")')).toBe(
      "\"'=HYPERLINK(\"\"http://evil\"\",\"\"click\"\")\"",
    );
  });

  it("neutralises + - @ prefixes on non-numeric values", () => {
    expect(csvEscape("+1+2")).toBe("'+1+2");
    expect(csvEscape("-2+3")).toBe("'-2+3");
    expect(csvEscape("@SUM(A1:A9)")).toBe("'@SUM(A1:A9)");
    expect(csvEscape("+-cmd")).toBe("'+-cmd");
  });

  it("neutralises tab/CR-prefixed formulas", () => {
    expect(csvEscape("\t=1+1")).toBe("'\t=1+1");
    expect(csvEscape("\r=1+1")).toBe("\"'\r=1+1\"");
    expect(csvEscape(" =1+1")).toBe("' =1+1");
  });

  it("keeps plain numbers with a leading sign intact", () => {
    expect(csvEscape("-12.34")).toBe("-12.34");
    expect(csvEscape("+12.34")).toBe("+12.34");
    expect(csvEscape(" -12.34")).toBe(" -12.34");
    expect(csvEscape("0")).toBe("0");
    expect(csvEscape("-")).toBe("'-");
  });

  it("keeps phone-like digit strings intact", () => {
    expect(csvEscape("447700900123")).toBe("447700900123");
    expect(csvEscape("+447700900123")).toBe("+447700900123");
  });

  it("still quotes commas, quotes and newlines", () => {
    expect(csvEscape("hello, world")).toBe('"hello, world"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape("line1\nline2")).toBe('"line1\nline2"');
    expect(csvEscape("hello")).toBe("hello");
    expect(csvEscape("")).toBe("");
  });

  it("prefixes first, then quotes when both apply", () => {
    expect(csvEscape("=1,2")).toBe("\"'=1,2\"");
  });
});
