import { describe, expect, it } from "vitest";
import { optionalText, optionalEmail, clientSchema, quotationPatchSchema, invoicePatchSchema, lineItemsSchema } from "@/lib/validators";

describe("optionalText", () => {
  it("accepts a normal string and trims it", () => {
    expect(optionalText(10).parse("  hello  ")).toBe("hello");
  });

  it("treats undefined, null and empty string as absent", () => {
    const schema = optionalText(10);
    expect(schema.parse(undefined)).toBeUndefined();
    expect(schema.parse(null)).toBeUndefined();
    expect(schema.parse("")).toBeUndefined();
  });

  it("rejects over-long input", () => {
    expect(() => optionalText(3).parse("four")).toThrow();
  });
});

describe("optionalEmail", () => {
  it("accepts a valid email", () => {
    expect(optionalEmail.parse("a@b.co.uk")).toBe("a@b.co.uk");
  });

  it("treats null as absent (quick-add clients send null)", () => {
    expect(optionalEmail.parse(null)).toBeUndefined();
    expect(optionalEmail.parse("")).toBeUndefined();
    expect(optionalEmail.parse(undefined)).toBeUndefined();
  });

  it("rejects an invalid email", () => {
    expect(() => optionalEmail.parse("not-an-email")).toThrow();
  });
});

describe("clientSchema", () => {
  it("allows a client without an email (the reported bug: null email rejected)", () => {
    const result = clientSchema.safeParse({ name: "Jane Smith", email: null, phone: null });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBeNull();
      expect(result.data.phone).toBeNull();
    }
  });

  it("persists empty optional fields as null (clear-on-empty)", () => {
    const result = clientSchema.safeParse({ name: "Jane Smith", email: "", phone: "", notes: "" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBeNull();
      expect(result.data.phone).toBeNull();
      expect(result.data.notes).toBeNull();
    }
  });

  it("rejects a missing name", () => {
    expect(clientSchema.safeParse({}).success).toBe(false);
  });

  it("accepts mobile, website and VAT number", () => {
    const result = clientSchema.safeParse({
      name: "Jane Smith",
      mobile: "07700 900000",
      website: "smithproperties.co.uk",
      vatNumber: "GB123456789",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.mobile).toBe("07700 900000");
      expect(result.data.website).toBe("https://smithproperties.co.uk");
      expect(result.data.vatNumber).toBe("GB123456789");
    }
  });

  it("rejects an invalid mobile number and an unresolvable website", () => {
    expect(clientSchema.safeParse({ name: "Jane Smith", mobile: "not a phone!!" }).success).toBe(false);
    expect(clientSchema.safeParse({ name: "Jane Smith", website: "not a url at all" }).success).toBe(false);
  });
});

describe("quotationPatchSchema", () => {
  it("accepts null site fields (JobFields clears them with null)", () => {
    const result = quotationPatchSchema.safeParse({
      siteAddressLine1: null,
      sitePostcode: null,
      workingHours: null,
      scheduleNotes: null,
      startDate: null,
      numWorkers: null,
    });
    expect(result.success).toBe(true);
  });

  it("accepts empty-string dates (QuoteEditor autosave sends '' for unset dates)", () => {
    const result = quotationPatchSchema.safeParse({ startDate: "", completionDate: "" });
    expect(result.success).toBe(true);
  });

  it("rejects invalid dates", () => {
    expect(quotationPatchSchema.safeParse({ startDate: "13/08/2026" }).success).toBe(false);
  });

  it("accepts tradeType and a spec sheet JSON blob", () => {
    const result = quotationPatchSchema.safeParse({
      tradeType: "Roofing & guttering",
      specJson: JSON.stringify([{ key: "roofAreaM2", label: "Roof area", type: "number", unit: "m²" }]),
    });
    expect(result.success).toBe(true);
  });

  it("clears tradeType and specJson with null", () => {
    const result = quotationPatchSchema.safeParse({ tradeType: null, specJson: null });
    expect(result.success).toBe(true);
  });
});

describe("invoicePatchSchema", () => {
  const lineItem = {
    description: "Balance of accepted quotation (overheads, contingency, discount, profit)",
    quantity: 1,
    unit: "",
    unitCostPence: -2107,
    labourHours: null,
    labourRatePencePerHour: null,
    vatRateBp: 2000,
    isManual: true,
    isAiSuggested: false,
    isConfirmed: true,
  };

  it("rejects a negative unitCostPence balancing line (negative costs are no longer allowed)", () => {
    const result = invoicePatchSchema.safeParse({
      title: "Extension Repair - replace damp course — invoice",
      description: "",
      vatRateBp: 2000,
      paymentDueDays: 30,
      clientIsBusiness: false,
      isCisReverseCharge: false,
      clientId: "cmsuhuwjl00eovqr0dftqgtvr",
      lineItems: [lineItem],
    });
    expect(result.success).toBe(false);
  });

  it("still rejects an absurdly negative unit cost", () => {
    expect(
      invoicePatchSchema.safeParse({
        title: "T",
        vatRateBp: 2000,
        paymentDueDays: 30,
        clientIsBusiness: false,
        isCisReverseCharge: false,
        clientId: "x",
        lineItems: [{ ...lineItem, unitCostPence: -1_000_000_000_001 }],
      }).success,
    ).toBe(false);
  });

  it("accepts the explicit revise opt-in and treats it as optional", () => {
    expect(invoicePatchSchema.safeParse({ title: "T", revise: true }).success).toBe(true);
    expect(invoicePatchSchema.safeParse({ title: "T", revise: false }).success).toBe(true);
    expect(invoicePatchSchema.safeParse({ title: "T" }).success).toBe(true);
  });
});

describe("assignedToId dormancy (M-02)", () => {
  it("strips assignedToId from quotationPatchSchema", () => {
    const result = quotationPatchSchema.safeParse({ title: "x", assignedToId: "user-foreign" });
    expect(result.success).toBe(true);
    expect(result.success && "assignedToId" in result.data).toBe(false);
  });

  it("strips assignedToId from invoicePatchSchema", () => {
    const result = invoicePatchSchema.safeParse({ title: "x", assignedToId: "user-foreign" });
    expect(result.success).toBe(true);
    expect(result.success && "assignedToId" in result.data).toBe(false);
  });
});

describe("lineItemsSchema categories", () => {
  const base = { description: "Site to job", quantity: 120, unit: "miles", unitCostPence: 45 };

  it("accepts MILEAGE items (previously 400'd autosave — stale enum)", () => {
    expect(lineItemsSchema.safeParse([{ ...base, category: "MILEAGE" }]).success).toBe(true);
  });

  it("accepts CAPITAL_ALLOWANCES items", () => {
    expect(lineItemsSchema.safeParse([{ ...base, category: "CAPITAL_ALLOWANCES" }]).success).toBe(true);
  });

  it("still rejects unknown categories", () => {
    expect(lineItemsSchema.safeParse([{ ...base, category: "FUEL" }]).success).toBe(false);
  });
});
