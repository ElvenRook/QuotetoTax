import { describe, expect, it } from "vitest";
import {
  parseCsvText,
  buildImportPreview,
  buildBlockPreview,
  guessLinesPerRecord,
  splitBlockLines,
  stripLabelPrefix,
  resolveMapping,
  validateClientRows,
  dedupeInFile,
  mapHeaderToField,
  normaliseHeader,
  CsvImportError,
  MAX_CSV_CHARS,
  MAX_LINES_PER_RECORD,
  type ClientCsvField,
  type ImportMappingEntry,
} from "@/lib/csv-clients";

describe("csv-clients — parsing", () => {
  it("parses a simple comma file", () => {
    expect(parseCsvText("name,email\nA,a@x.com\nB,b@x.com")).toEqual([
      ["name", "email"],
      ["A", "a@x.com"],
      ["B", "b@x.com"],
    ]);
  });

  it("handles quoted fields containing commas", () => {
    expect(parseCsvText('name,email\n"Smith, John",j@x.com')).toEqual([
      ["name", "email"],
      ["Smith, John", "j@x.com"],
    ]);
  });

  it("handles quoted fields containing newlines", () => {
    expect(parseCsvText('name,notes\n"Mrs A","first line\nsecond line"')).toEqual([
      ["name", "notes"],
      ["Mrs A", "first line\nsecond line"],
    ]);
  });

  it("handles CRLF line endings and a leading BOM", () => {
    expect(parseCsvText("\uFEFFname,email\r\nA,a@x.com\r\n")).toEqual([
      ["name", "email"],
      ["A", "a@x.com"],
    ]);
  });

  it("auto-detects a semicolon delimiter (European Excel exports)", () => {
    expect(parseCsvText("name;email\nA;a@x.com")).toEqual([
      ["name", "email"],
      ["A", "a@x.com"],
    ]);
  });

  it("trims cells and drops fully-empty rows", () => {
    expect(parseCsvText(" name , email \n A , a@x.com \n \n")).toEqual([
      ["name", "email"],
      ["A", "a@x.com"],
    ]);
  });
});

describe("csv-clients — header mapping", () => {
  it("matches common synonyms case-insensitively", () => {
    expect(mapHeaderToField("Full Name")).toBe("name");
    expect(mapHeaderToField("client name")).toBe("name");
    expect(mapHeaderToField("Company Name")).toBe("companyName");
    expect(mapHeaderToField("Organisation")).toBe("companyName");
    expect(mapHeaderToField("E-Mail")).toBe("email");
    expect(mapHeaderToField("Mobile Number")).toBe("mobile");
    expect(mapHeaderToField("Post Code")).toBe("postcode");
    expect(mapHeaderToField("ZIP")).toBe("postcode");
    expect(mapHeaderToField("Town")).toBe("city");
    expect(mapHeaderToField("County")).toBe("county");
    expect(mapHeaderToField("Street Address")).toBe("addressLine1");
  });

  it("matches the new mobile, website and VAT synonyms", () => {
    expect(mapHeaderToField("Mobile")).toBe("mobile");
    expect(mapHeaderToField("Cell Phone")).toBe("mobile");
    expect(mapHeaderToField("WhatsApp Number")).toBe("mobile");
    expect(mapHeaderToField("Website")).toBe("website");
    expect(mapHeaderToField("Web Address")).toBe("website");
    expect(mapHeaderToField("URL")).toBe("website");
    expect(mapHeaderToField("VAT Number")).toBe("vatNumber");
    expect(mapHeaderToField("VAT Reg")).toBe("vatNumber");
  });

  it("normalises punctuation and whitespace in headers", () => {
    expect(normaliseHeader("  Address Line 1 ")).toBe("address line 1");
    expect(normaliseHeader("E-Mail (Work)")).toBe("e mail work");
  });

  it("leaves unknown columns unmapped", () => {
    expect(mapHeaderToField("Favourite Colour")).toBeNull();
    expect(mapHeaderToField("")).toBeNull();
  });
});

describe("csv-clients — preview", () => {
  it("treats row 1 as the header and reports data rows", () => {
    const preview = buildImportPreview("Name,Email\nA,a@x.com\nB,b@x.com");
    expect(preview.headers).toEqual(["Name", "Email"]);
    expect(preview.dataRows).toEqual([
      ["A", "a@x.com"],
      ["B", "b@x.com"],
    ]);
    expect(preview.mapping).toEqual([
      { header: "Name", field: "name" },
      { header: "Email", field: "email" },
    ]);
  });

  it("labels empty header cells as Column N and leaves them unmapped", () => {
    const preview = buildImportPreview("Name,\nA,a@x.com");
    expect(preview.headers).toEqual(["Name", "Column 2"]);
    expect(preview.mapping[1]).toEqual({ header: "Column 2", field: null });
  });

  it("rejects an empty file", () => {
    expect(() => buildImportPreview("")).toThrow(CsvImportError);
    expect(() => buildImportPreview("\n\n")).toThrow(CsvImportError);
  });

  it("rejects files over the row cap", () => {
    const rows = Array.from({ length: 5001 }, (_, i) => `Name ${i},n${i}@x.com`).join("\n");
    const csv = `Name,Email\n${rows}`;
    expect(() => buildImportPreview(csv)).toThrow(CsvImportError);
  });

  it("rejects files over the character cap with a friendly message", () => {
    const csv = "A".repeat(MAX_CSV_CHARS + 1);
    expect(() => buildImportPreview(csv)).toThrow("keep it under 1 MB");
  });

  it("accepts a file right at the character cap", () => {
    const nameLen = MAX_CSV_CHARS - "Name,Email\n".length - "a@x.com".length - 1;
    const csv = `Name,Email\n${"A".repeat(nameLen)},a@x.com`;
    expect(csv.length).toBe(MAX_CSV_CHARS);
    const preview = buildImportPreview(csv);
    expect(preview.dataRows).toHaveLength(1);
  });

  it("keeps the character cap aligned with the 1 MB byte gate", () => {
    expect(MAX_CSV_CHARS).toBe(1024 * 1024);
  });
});

describe("csv-clients — row validation", () => {
  const mapping: { header: string; field: ClientCsvField | null }[] = [
    { header: "Name", field: "name" },
    { header: "Email", field: "email" },
    { header: "Phone", field: "phone" },
  ];

  it("validates good rows and numbers them from 2 (after the header)", () => {
    const { validRows, errors } = validateClientRows([["A", "a@x.com", "0117 496 0000"]], mapping);
    expect(errors).toEqual([]);
    expect(validRows).toEqual([{ name: "A", email: "a@x.com", phone: "0117 496 0000" }]);
  });

  it("reports a missing name with a friendly reason and the right row number", () => {
    const dataRows = [
      ["A", "a@x.com", ""],
      ["", "b@x.com", ""],
      ["C", "c@x.com", ""],
    ];
    const { validRows, errors } = validateClientRows(dataRows, mapping);
    expect(validRows).toHaveLength(2);
    expect(errors).toEqual([{ rowNumber: 3, reason: "Client name is required" }]);
  });

  it("reports invalid emails and phones with friendly reasons", () => {
    const dataRows = [["A", "not-an-email", "0117 496 0000"]];
    const { errors } = validateClientRows(dataRows, mapping);
    expect(errors[0].reason).toBe("Invalid email address");

    const phoneErrors = validateClientRows([["A", "a@x.com", "not a phone!!"]], mapping);
    expect(phoneErrors.errors[0].reason).toBe("Invalid phone number");
  });

  it("coerces empty optional cells to null", () => {
    const { validRows } = validateClientRows([["A", "", ""]], mapping);
    expect(validRows[0].email).toBeNull();
    expect(validRows[0].phone).toBeNull();
  });

  it("collects values for existing custom fields under their field id", () => {
    const withCustom: ImportMappingEntry[] = [
      { header: "Name", field: "name" },
      { header: "Facebook", field: null, customFieldId: "cf-facebook" },
    ];
    const { validRows, errors } = validateClientRows([["A", "facebook.com/acme"]], withCustom);
    expect(errors).toEqual([]);
    expect(validRows[0]).toEqual({ name: "A", customValues: { "cf-facebook": "facebook.com/acme" } });
  });

  it("collects values for new (to-be-created) custom fields under a new: key", () => {
    const withNew: ImportMappingEntry[] = [
      { header: "Name", field: "name" },
      { header: "Google site", field: null, newFieldName: "Google site" },
    ];
    const { validRows } = validateClientRows([["A", "g.page/acme"]], withNew);
    expect(validRows[0]).toEqual({ name: "A", customValues: { "new:Google site": "g.page/acme" } });
  });

  it("skips empty custom cells and caps long custom values at 4000 chars", () => {
    const withCustom: ImportMappingEntry[] = [
      { header: "Name", field: "name" },
      { header: "Facebook", field: null, customFieldId: "cf-facebook" },
    ];
    const { validRows } = validateClientRows([["A", ""], ["B", "x".repeat(5000)]], withCustom);
    expect(validRows[0].customValues).toBeUndefined();
    expect(validRows[1].customValues).toEqual({ "cf-facebook": "x".repeat(4000) });
  });
});

describe("csv-clients — in-file dedupe", () => {
  it("drops repeat emails case- and whitespace-insensitively", () => {
    const rows = [
      { name: "A", email: "a@x.com" },
      { name: "A again", email: "  A@X.COM  " },
      { name: "B", email: "b@x.com" },
    ];
    const { rows: kept, skippedInFile } = dedupeInFile(rows);
    expect(kept).toHaveLength(2);
    expect(skippedInFile).toEqual(["  A@X.COM  "]);
    expect(kept.map((r) => r.name)).toEqual(["A", "B"]);
  });

  it("never dedupes rows without an email", () => {
    const rows = [
      { name: "A" },
      { name: "A (no email)" },
      { name: "A (still no email)" },
    ];
    const { rows: kept, skippedInFile } = dedupeInFile(rows);
    expect(kept).toHaveLength(3);
    expect(skippedInFile).toEqual([]);
  });
});

describe("csv-clients — line-per-field (scraper dump) mode", () => {
  // 5 records × 8 lines: name, website, phone, address, N/A ×3, Facebook label.
  const SCRAPER_TEXT = [
    "Safe Gas Heating & Plumbing Ltd",
    "http://www.crawleyplumbers.co.uk/",
    "07846 750359",
    " 36 The Mdw, Crawley RH10 3RQ",
    "N/A",
    "N/A",
    "N/A",
    "Facebook: https://www.facebook.com/SafeGasHeatingPlumbing",
    "Coastal Drains Ltd",
    "https://coastaldrains.co.uk/",
    "01903 766353",
    "Unit 3, Wayside, 7 Commerce Way, Sompting, Lancing BN15 8SW",
    "N/A",
    "N/A",
    "Group-77@2x.png, info@coastaldrains.co.uk, tom-hoppe-ycBgDfqqcHw-unsplash@2x-1400x1150.jpg",
    "Facebook: https://www.facebook.com/tr",
    "LMF Plumbing and Heating",
    "https://www.lmfplumbingandheating.uk/",
    "N/A",
    "N/A",
    "N/A",
    "N/A",
    "lewis@lmfplumbingandheating.net",
    "N/A",
    "E J Becket Plumbing & Heating",
    "http://www.ejbecket.com/",
    "07707 229073",
    "N/A",
    "N/A",
    "N/A",
    ", Eddy@ejbecket.com, eddy@ejbecket.com",
    "Facebook: https://facebook.com/https",
    "JE Plumbing & Heating",
    "http://www.jeplumbing-heating.co.uk/",
    "07939 577137",
    "N/A",
    "N/A",
    "N/A",
    "josh@jeplumbing-heating.co.uk",
    "Facebook: https://www.facebook.com/JEPlumbing",
  ].join("\n");

  it("splits text into trimmed, non-empty lines (BOM tolerated)", () => {
    expect(splitBlockLines("\uFEFFA\n B \n\nC\r\n D")).toEqual(["A", "B", "C", "D"]);
  });

  it("strips only known label prefixes", () => {
    expect(stripLabelPrefix("Facebook: https://fb.com/x")).toEqual({ label: "Facebook", value: "https://fb.com/x" });
    expect(stripLabelPrefix("Email: jane@x.com")).toEqual({ label: "Email", value: "jane@x.com" });
    expect(stripLabelPrefix("https://x.com/page")).toEqual({ label: null, value: "https://x.com/page" });
    expect(stripLabelPrefix("36 The Mdw, Crawley RH10 3RQ")).toEqual({ label: null, value: "36 The Mdw, Crawley RH10 3RQ" });
  });

  it("guesses 8 lines per record for the scraper dump", () => {
    expect(guessLinesPerRecord(SCRAPER_TEXT)).toBe(8);
  });

  it("guesses other consistent layouts", () => {
    const four = ["A Ltd", "a@x.com", "07846 000000", "N/A"].join("\n") + "\n" + ["B Ltd", "b@x.com", "07846 111111", "N/A"].join("\n");
    expect(guessLinesPerRecord(four)).toBe(4);
  });

  it("builds a preview: blanks dropped, prefixes stripped, junk line unmapped", () => {
    const preview = buildBlockPreview(SCRAPER_TEXT, 8);
    expect(preview.headers).toEqual(Array.from({ length: 8 }, (_, i) => `Line ${i + 1}`));
    expect(preview.linesPerRecord).toBe(8);
    expect(preview.partialLines).toBe(0);
    expect(preview.dataRows).toHaveLength(5);
    expect(preview.dataRows[0]).toEqual([
      "Safe Gas Heating & Plumbing Ltd",
      "http://www.crawleyplumbers.co.uk/",
      "07846 750359",
      "36 The Mdw, Crawley RH10 3RQ",
      "",
      "",
      "",
      "https://www.facebook.com/SafeGasHeatingPlumbing",
    ]);
    // Line 1 → name, line 2 → website, line 3 → mobile (WhatsApp), line 8 → new Facebook field.
    const byLine = Object.fromEntries(preview.mapping.map((m) => [m.header, m]));
    expect(byLine["Line 1"]).toEqual({ header: "Line 1", field: "name" });
    expect(byLine["Line 2"]).toEqual({ header: "Line 2", field: "website" });
    expect(byLine["Line 3"]).toEqual({ header: "Line 3", field: "mobile" });
    expect(byLine["Line 8"]).toEqual({ header: "Line 8", field: null, newFieldName: "Facebook" });
    // Mixed junk/email lines get no suggestion — the user decides.
    expect(byLine["Line 7"].field).toBeNull();
    expect(byLine["Line 7"].newFieldName).toBeUndefined();
  });

  it("drops an incomplete trailing record and reports it", () => {
    const truncated = SCRAPER_TEXT + "\nFacebook: https://www.";
    const preview = buildBlockPreview(truncated, 8);
    expect(preview.dataRows).toHaveLength(5);
    expect(preview.partialLines).toBe(1);
  });

  it("enforces the per-record line cap", () => {
    expect(() => buildBlockPreview("A\nB\nC", MAX_LINES_PER_RECORD + 1)).toThrow(CsvImportError);
    expect(() => buildBlockPreview("", 8)).toThrow(CsvImportError);
  });

  it("validates block rows with row numbers from 1", () => {
    const preview = buildBlockPreview("A Ltd\na@x.com", 2);
    const mapping: ImportMappingEntry[] = [
      { header: "Line 1", field: "name" },
      { header: "Line 2", field: "email" },
    ];
    const { validRows, errors } = validateClientRows(preview.dataRows, mapping, 1);
    expect(validRows).toEqual([{ name: "A Ltd", email: "a@x.com" }]);
    expect(errors).toEqual([]);

    const missing = validateClientRows([["", "a@x.com"]], mapping, 1);
    expect(missing.errors).toEqual([{ rowNumber: 1, reason: "Client name is required" }]);
  });

  it("resolves user mapping choices on top of the auto layout", () => {
    const auto: ImportMappingEntry[] = [
      { header: "Line 1", field: "name" },
      { header: "Line 8", field: null, newFieldName: "Facebook" },
    ];
    const customFields = [{ id: "cf-1", name: "Facebook" }];
    // User remaps line 8 to the now-existing Facebook field.
    const resolved = resolveMapping(auto, { "Line 8": "new:Facebook" }, customFields);
    expect(resolved[1]).toEqual({ header: "Line 8", field: null, customFieldId: "cf-1" });
    // An untouched column keeps its auto suggestion.
    expect(resolveMapping(auto, { "Line 1": "name" }, customFields)[0].field).toBe("name");
    // Unrecognised value → ignored.
    expect(resolveMapping(auto, { "Line 8": "bogus" }, customFields)[1].field).toBeNull();
  });
});