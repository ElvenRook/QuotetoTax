import { describe, it, expect, vi } from "vitest";

// Mock server-only so the RBAC module can be imported in tests
vi.mock("server-only", () => ({}));

// Mock ApiError to avoid importing from @/server/errors
vi.mock("@/server/errors", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

// Mock auth types
vi.mock("@/server/auth", () => ({
  type: {},
}));

const { can, authorize, toAppRole } = await import("@/server/rbac");

describe("RBAC permission matrix", () => {
  describe("owner role", () => {
    it("has all permissions", () => {
      const resources = [
        "quotation", "invoice", "client", "calendar", "settings", "team",
        "expense", "mileage", "job", "asset", "bank", "receipt", "vat",
        "cis", "tax", "recurringInvoice", "floorPlan",
      ];
      const actions = ["create", "read", "update", "delete"];

      for (const resource of resources) {
        for (const action of actions) {
          expect(can("owner", `${resource}:${action}`)).toBe(true);
        }
      }
    });
  });

  describe("admin role", () => {
    it("can CRUD quotations", () => {
      expect(can("admin", "quotation:create")).toBe(true);
      expect(can("admin", "quotation:read")).toBe(true);
      expect(can("admin", "quotation:update")).toBe(true);
      expect(can("admin", "quotation:delete")).toBe(true);
    });

    it("can CRUD invoices", () => {
      expect(can("admin", "invoice:create")).toBe(true);
      expect(can("admin", "invoice:read")).toBe(true);
      expect(can("admin", "invoice:update")).toBe(true);
      expect(can("admin", "invoice:delete")).toBe(true);
    });

    it("can read settings but not update", () => {
      expect(can("admin", "settings:read")).toBe(true);
      expect(can("admin", "settings:update")).toBe(false);
      expect(can("admin", "settings:delete")).toBe(false);
    });

    it("can manage team", () => {
      expect(can("admin", "team:create")).toBe(true);
      expect(can("admin", "team:read")).toBe(true);
      expect(can("admin", "team:update")).toBe(true);
      expect(can("admin", "team:delete")).toBe(true);
    });

    it("can manage expenses", () => {
      expect(can("admin", "expense:create")).toBe(true);
      expect(can("admin", "expense:read")).toBe(true);
      expect(can("admin", "expense:update")).toBe(true);
      expect(can("admin", "expense:delete")).toBe(true);
    });

    it("can read tax but not create", () => {
      expect(can("admin", "tax:read")).toBe(true);
      expect(can("admin", "tax:create")).toBe(false);
    });
  });

  describe("member role", () => {
    it("can create/read/update quotations but not delete", () => {
      expect(can("member", "quotation:create")).toBe(true);
      expect(can("member", "quotation:read")).toBe(true);
      expect(can("member", "quotation:update")).toBe(true);
      expect(can("member", "quotation:delete")).toBe(false);
    });

    it("can create/read invoices but not update/delete", () => {
      expect(can("member", "invoice:create")).toBe(true);
      expect(can("member", "invoice:read")).toBe(true);
      expect(can("member", "invoice:update")).toBe(false);
      expect(can("member", "invoice:delete")).toBe(false);
    });

    it("can create/read clients but not update/delete", () => {
      expect(can("member", "client:create")).toBe(true);
      expect(can("member", "client:read")).toBe(true);
      expect(can("member", "client:update")).toBe(false);
      expect(can("member", "client:delete")).toBe(false);
    });

    it("cannot access settings", () => {
      expect(can("member", "settings:read")).toBe(false);
      expect(can("member", "settings:update")).toBe(false);
    });

    it("can only read team", () => {
      expect(can("member", "team:read")).toBe(true);
      expect(can("member", "team:create")).toBe(false);
      expect(can("member", "team:update")).toBe(false);
      expect(can("member", "team:delete")).toBe(false);
    });

    it("can read assets but not create/update/delete", () => {
      expect(can("member", "asset:read")).toBe(true);
      expect(can("member", "asset:create")).toBe(false);
      expect(can("member", "asset:update")).toBe(false);
      expect(can("member", "asset:delete")).toBe(false);
    });

    it("can read VAT but not compute", () => {
      expect(can("member", "vat:read")).toBe(true);
      expect(can("member", "vat:create")).toBe(false);
    });
  });

  describe("unknown role", () => {
    it("denies all permissions", () => {
      expect(can("unknown" as any, "quotation:read")).toBe(false); // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(can("unknown" as any, "quotation:create")).toBe(false); // eslint-disable-line @typescript-eslint/no-explicit-any
    });
  });
});

describe("authorize()", () => {
  it("does not throw for permitted actions", () => {
    expect(() => authorize("owner", "quotation:create")).not.toThrow();
    expect(() => authorize("admin", "quotation:read")).not.toThrow();
    expect(() => authorize("member", "quotation:create")).not.toThrow();
  });

  it("throws 403 for denied actions", () => {
    try {
      authorize("member", "quotation:delete");
      expect.fail("should have thrown");
    } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(e.status).toBe(403);
      expect(e.message).toContain("quotation:delete");
    }
  });

  it("throws 403 for admin settings update", () => {
    try {
      authorize("admin", "settings:update");
      expect.fail("should have thrown");
    } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      expect(e.status).toBe(403);
    }
  });
});

describe("toAppRole()", () => {
  it("returns 'owner' for owner string", () => {
    expect(toAppRole("owner")).toBe("owner");
  });

  it("returns 'admin' for admin string", () => {
    expect(toAppRole("admin")).toBe("admin");
  });

  it("returns 'member' for any other string", () => {
    expect(toAppRole("member")).toBe("member");
    expect(toAppRole("unknown")).toBe("member");
  });

  it("returns 'member' for null/undefined", () => {
    expect(toAppRole(null)).toBe("member");
    expect(toAppRole(undefined)).toBe("member");
  });
});
