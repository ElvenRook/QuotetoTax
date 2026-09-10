import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/server/db", () => ({
  db: {
    client: {
      findMany: vi.fn(),
      createMany: vi.fn(),
    },
  },
}));

vi.mock("@/server/businesses", () => ({
  getBusinessIdForOwner: vi.fn().mockResolvedValue("biz-1"),
  getBusinessWithSettings: vi.fn().mockResolvedValue({ id: "biz-1", settings: {} }),
}));

import { db } from "@/server/db";
import { importClients, clientEmailsForBusiness } from "@/server/clients";

const findMany = vi.mocked(db.client.findMany);
const createMany = vi.mocked(db.client.createMany);

describe("importClients — dedupe + bulk create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createMany.mockImplementation((async (args: { data: unknown[] }) => ({ count: args.data.length })) as never);
  });

  it("skips rows whose email already exists in the business and imports the rest", async () => {
    findMany.mockResolvedValue([{ email: "a@x.com" }] as never);
    const existing = await clientEmailsForBusiness("biz-1");

    const result = await importClients(
      "biz-1",
      "org-1",
      [
        { name: "A", email: "a@x.com" },
        { name: "B", email: "b@x.com" },
      ],
      existing,
    );

    expect(result).toEqual({ imported: 1, skippedExisting: 1, skippedInFile: 0 });
    expect(createMany).toHaveBeenCalledWith({
      data: [{ businessId: "biz-1", organizationId: "org-1", name: "B", email: "b@x.com" }],
    });
  });

  it("normalises email comparison (case + surrounding spaces)", async () => {
    findMany.mockResolvedValue([{ email: "A@X.com " }] as never);
    const existing = await clientEmailsForBusiness("biz-1");
    expect(existing.has("a@x.com")).toBe(true);

    const result = await importClients("biz-1", "org-1", [{ name: "A", email: "a@x.com" }], existing);
    expect(result.imported).toBe(0);
    expect(result.skippedExisting).toBe(1);
    expect(createMany).not.toHaveBeenCalled();
  });

  it("drops in-file duplicates and reports them", async () => {
    findMany.mockResolvedValue([] as never);
    const existing = await clientEmailsForBusiness("biz-1");

    const result = await importClients(
      "biz-1",
      "org-1",
      [
        { name: "A", email: "a@x.com" },
        { name: "A again", email: "A@X.COM" },
      ],
      existing,
    );

    expect(result).toEqual({ imported: 1, skippedExisting: 0, skippedInFile: 1 });
    expect(createMany).toHaveBeenCalledWith({
      data: [{ businessId: "biz-1", organizationId: "org-1", name: "A", email: "a@x.com" }],
    });
  });

  it("never dedupes rows without an email", async () => {
    findMany.mockResolvedValue([] as never);
    const existing = await clientEmailsForBusiness("biz-1");

    const result = await importClients("biz-1", "org-1", [{ name: "A" }, { name: "A (no email)" }], existing);

    expect(result).toEqual({ imported: 2, skippedExisting: 0, skippedInFile: 0 });
  });

  it("returns zeroed counts and skips the write when everything is a duplicate", async () => {
    findMany.mockResolvedValue([{ email: "a@x.com" }] as never);
    const existing = await clientEmailsForBusiness("biz-1");

    const result = await importClients("biz-1", "org-1", [{ name: "A", email: "a@x.com" }], existing);

    expect(result).toEqual({ imported: 0, skippedExisting: 1, skippedInFile: 0 });
    expect(createMany).not.toHaveBeenCalled();
  });

  it("stamps the caller's own businessId on every inserted row", async () => {
    findMany.mockResolvedValue([] as never);
    const existing = await clientEmailsForBusiness("biz-1");

    const _result = await importClients(
      "biz-1",
      "org-1",
      [
        { name: "A", email: "a@x.com" },
        { name: "B", email: "b@x.com" },
      ],
      existing,
    );

    const inserted = createMany.mock.calls[0]![0]!.data as Array<{ businessId: string }>;
    expect(inserted.every((r) => r.businessId === "biz-1")).toBe(true);
  });
});