import { describe, expect, it } from "vitest";
import {
  type CertificateStatus,
  type CertificateCategory,
  CERT_TYPE_LABELS,
  CERT_TYPE_CATEGORY,
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  CATEGORY_ACTIVE_COLORS,
  STATUS_LABELS,
  STATUS_COLORS,
  DEFAULT_VALIDITY_DAYS,
  CERT_TYPES_ORDERED,
} from "@/lib/certificate-types";

describe("certificate-types", () => {
  describe("CERT_TYPE_LABELS", () => {
    it("has a label for every type in CERT_TYPES_ORDERED", () => {
      for (const type of CERT_TYPES_ORDERED) {
        expect(CERT_TYPE_LABELS[type]).toBeTruthy();
        expect(typeof CERT_TYPE_LABELS[type]).toBe("string");
      }
    });

    it("has 31 certificate types (30 named + UPLOAD)", () => {
      expect(CERT_TYPES_ORDERED).toHaveLength(31);
    });
  });

  describe("CERT_TYPE_CATEGORY", () => {
    it("has a category for every type", () => {
      for (const type of CERT_TYPES_ORDERED) {
        expect(CERT_TYPE_CATEGORY[type]).toBeTruthy();
      }
    });

    it("maps gas types correctly", () => {
      expect(CERT_TYPE_CATEGORY.CP12).toBe("gas");
      expect(CERT_TYPE_CATEGORY.BOILER_SERVICE).toBe("gas");
      expect(CERT_TYPE_CATEGORY.COMMERCIAL_GAS).toBe("gas");
    });

    it("maps electrical types correctly", () => {
      expect(CERT_TYPE_CATEGORY.EICR).toBe("electrical");
      expect(CERT_TYPE_CATEGORY.EIC).toBe("electrical");
      expect(CERT_TYPE_CATEGORY.PAT).toBe("electrical");
    });

    it("maps fire types correctly", () => {
      expect(CERT_TYPE_CATEGORY.FIRE_ALARM).toBe("fire");
      expect(CERT_TYPE_CATEGORY.EMERGENCY_LIGHT).toBe("fire");
      expect(CERT_TYPE_CATEGORY.FIRE_RISK).toBe("fire");
    });

    it("maps safety types correctly", () => {
      expect(CERT_TYPE_CATEGORY.LEGIONELLA).toBe("safety");
      expect(CERT_TYPE_CATEGORY.PASMA).toBe("safety");
      expect(CERT_TYPE_CATEGORY.CSCS).toBe("safety");
    });

    it("maps UPLOAD to general", () => {
      expect(CERT_TYPE_CATEGORY.UPLOAD).toBe("general");
    });
  });

  describe("CATEGORY_LABELS", () => {
    it("has labels for all categories", () => {
      const categories: CertificateCategory[] = [
        "gas", "oil", "electrical", "fire", "safety", "water", "renewables", "general",
      ];
      for (const cat of categories) {
        expect(CATEGORY_LABELS[cat]).toBeTruthy();
      }
    });
  });

  describe("CATEGORY_COLORS", () => {
    it("has color classes for all categories", () => {
      const categories: CertificateCategory[] = [
        "gas", "oil", "electrical", "fire", "safety", "water", "renewables", "general",
      ];
      for (const cat of categories) {
        expect(CATEGORY_COLORS[cat]).toContain("bg-");
        expect(CATEGORY_ACTIVE_COLORS[cat]).toContain("ring-");
      }
    });
  });

  describe("STATUS_LABELS", () => {
    it("has labels for all statuses", () => {
      const statuses: CertificateStatus[] = ["DRAFT", "COMPLETED", "ARCHIVED"];
      for (const status of statuses) {
        expect(STATUS_LABELS[status]).toBeTruthy();
        expect(STATUS_COLORS[status]).toBeTruthy();
      }
    });
  });

  describe("DEFAULT_VALIDITY_DAYS", () => {
    it("has validity for common types", () => {
      expect(DEFAULT_VALIDITY_DAYS.CP12).toBe(365);
      expect(DEFAULT_VALIDITY_DAYS.EICR).toBe(1825);
      expect(DEFAULT_VALIDITY_DAYS.EIC).toBe(3650);
      expect(DEFAULT_VALIDITY_DAYS.PAT).toBe(365);
    });

    it("has validity for all non-UPLOAD types", () => {
      const nonUploadTypes = CERT_TYPES_ORDERED.filter((t) => t !== "UPLOAD");
      for (const type of nonUploadTypes) {
        expect(DEFAULT_VALIDITY_DAYS[type]).toBeGreaterThan(0);
      }
    });
  });

  describe("CERT_TYPES_ORDERED", () => {
    it("starts with gas types", () => {
      expect(CERT_TYPES_ORDERED[0]).toBe("CP12");
      expect(CERT_TYPES_ORDERED[1]).toBe("CP14");
    });

    it("ends with UPLOAD", () => {
      expect(CERT_TYPES_ORDERED[CERT_TYPES_ORDERED.length - 1]).toBe("UPLOAD");
    });

    it("has no duplicates", () => {
      const unique = new Set(CERT_TYPES_ORDERED);
      expect(unique.size).toBe(CERT_TYPES_ORDERED.length);
    });
  });
});
