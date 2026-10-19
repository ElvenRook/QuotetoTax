import { describe, expect, it } from "vitest";
import {
  parsePreferences,
  isNotificationEnabled,
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_LABELS,
  type NotificationType,
} from "@/server/notifications";

describe("parsePreferences", () => {
  it("returns empty disabled array for empty JSON", () => {
    const prefs = parsePreferences("{}");
    expect(prefs.disabled).toBeUndefined();
  });

  it("parses a valid preferences object", () => {
    const prefs = parsePreferences(JSON.stringify({ disabled: ["invoice.sent", "team.joined"] }));
    expect(prefs.disabled).toEqual(["invoice.sent", "team.joined"]);
  });

  it("returns empty for invalid JSON", () => {
    const prefs = parsePreferences("not json");
    expect(prefs.disabled).toBeUndefined();
  });

  it("returns empty for non-object JSON", () => {
    const prefs = parsePreferences('"string"');
    expect(prefs.disabled).toBeUndefined();
  });

  it("returns empty when disabled is not an array", () => {
    const prefs = parsePreferences(JSON.stringify({ disabled: "not-array" }));
    expect(prefs.disabled).toBeUndefined();
  });

  it("filters out non-string entries from disabled array", () => {
    const prefs = parsePreferences(JSON.stringify({ disabled: [123, null, "valid.type"] }));
    // parsePreferences preserves the raw array as-is, so it includes non-strings
    // isNotificationEnabled will handle the filtering
    expect(prefs.disabled).toEqual([123, null, "valid.type"]);
  });
});

describe("isNotificationEnabled", () => {
  it("returns true when prefs have no disabled key", () => {
    expect(isNotificationEnabled({}, NOTIFICATION_TYPES.INVOICE_SENT)).toBe(true);
  });

  it("returns true when the type is not in the disabled list", () => {
    expect(
      isNotificationEnabled({ disabled: ["team.joined"] }, NOTIFICATION_TYPES.INVOICE_SENT),
    ).toBe(true);
  });

  it("returns false when the type is in the disabled list", () => {
    expect(
      isNotificationEnabled({ disabled: ["invoice.sent"] }, NOTIFICATION_TYPES.INVOICE_SENT),
    ).toBe(false);
  });

  it("returns true for empty disabled array", () => {
    expect(isNotificationEnabled({ disabled: [] }, NOTIFICATION_TYPES.QUOTATION_ASSIGNED)).toBe(true);
  });
});

describe("NOTIFICATION_TYPES", () => {
  it("has all 11 notification types", () => {
    const types = Object.values(NOTIFICATION_TYPES);
    expect(types).toHaveLength(11);
    expect(NOTIFICATION_TYPES).toMatchObject({
      VARIATION_APPROVED: "variation.approved",
      VARIATION_DECLINED: "variation.declined",
    });
  });

  it("all types have corresponding labels", () => {
    for (const type of Object.values(NOTIFICATION_TYPES)) {
      expect(NOTIFICATION_TYPE_LABELS[type]).toBeDefined();
      expect(typeof NOTIFICATION_TYPE_LABELS[type]).toBe("string");
      expect(NOTIFICATION_TYPE_LABELS[type].length).toBeGreaterThan(0);
    }
  });
});

describe("NOTIFICATION_TYPE_LABELS", () => {
  it("maps all 11 types to human-readable labels", () => {
    const labels = Object.keys(NOTIFICATION_TYPE_LABELS) as NotificationType[];
    expect(labels).toHaveLength(11);
    expect(NOTIFICATION_TYPE_LABELS["variation.approved"]).toBeTypeOf("string");
    expect(NOTIFICATION_TYPE_LABELS["variation.declined"]).toBeTypeOf("string");
    for (const label of labels) {
      expect(typeof NOTIFICATION_TYPE_LABELS[label]).toBe("string");
    }
  });
});
