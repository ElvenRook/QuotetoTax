import { describe, expect, it, vi, beforeEach } from "vitest";

const { mocks } = vi.hoisted(() => ({
  mocks: {
    writeAudit: vi.fn().mockResolvedValue(undefined),
    invoiceDelete: vi.fn().mockResolvedValue(undefined),
    getInvoiceForOwner: vi.fn(),
    requireOrg: vi.fn(),
    authorizeOrg: vi.fn(),
    getClientIp: vi.fn().mockReturnValue("1.2.3.4"),
    jsonOk: vi.fn((body: unknown) => ({ status: 200, body })),
    jsonError: vi.fn((message: string, status: number) => ({ status, body: { error: message } })),
    handleApiError: vi.fn((e: unknown) => ({ status: 500, body: { error: String(e) } })),
    readJson: vi.fn(),
  },
}));

vi.mock("@/server/org", () => ({ requireOrg: mocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: mocks.authorizeOrg }));
vi.mock("@/server/invoices", () => ({ getInvoiceForOwner: mocks.getInvoiceForOwner }));
vi.mock("@/server/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/server/api-utils", () => ({
  getClientIp: mocks.getClientIp,
  jsonOk: mocks.jsonOk,
  jsonError: mocks.jsonError,
  handleApiError: mocks.handleApiError,
  readJson: mocks.readJson,
}));
vi.mock("@/server/db", () => ({
  db: { invoice: { delete: mocks.invoiceDelete } },
}));
vi.mock("@/lib/validators", () => ({ invoicePatchSchema: { safeParse: () => ({ success: true, data: {} }) } }));

import { DELETE } from "@/app/api/credit-notes/[id]/route";

const draftCreditNote = {
  id: "cn-1",
  type: "CREDIT_NOTE",
  status: "DRAFT",
  invoiceNumber: "CN-00001-2026",
};

describe("DELETE /api/credit-notes/[id] — D-03 audit-before-delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOrg.mockResolvedValue({
      session: { user: { id: "user-1" } },
      businessId: "biz-1",
    });
    mocks.getInvoiceForOwner.mockResolvedValue(draftCreditNote);
    mocks.invoiceDelete.mockResolvedValue(draftCreditNote);
    mocks.writeAudit.mockResolvedValue(undefined);
    mocks.getClientIp.mockReturnValue("1.2.3.4");
    mocks.jsonOk.mockImplementation((body: unknown) => ({ status: 200, body }));
    mocks.handleApiError.mockImplementation((e: unknown) => ({ status: 500, body: { error: String(e) } }));
  });

  it("writes the audit row before the hard delete", async () => {
    const order: string[] = [];
    mocks.writeAudit.mockImplementation(async () => {
      order.push("writeAudit");
    });
    mocks.invoiceDelete.mockImplementation(async () => {
      order.push("invoice.delete");
      return draftCreditNote;
    });

    const req = { headers: new Headers() } as never;
    const res = await DELETE(req, { params: Promise.resolve({ id: "cn-1" }) });

    expect(res.status).toBe(200);
    expect(order).toEqual(["writeAudit", "invoice.delete"]);
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "credit-note.delete",
        invoiceId: "cn-1",
        businessId: "biz-1",
        userId: "user-1",
        metadata: { invoiceNumber: "CN-00001-2026" },
      }),
    );
    expect(mocks.invoiceDelete).toHaveBeenCalledWith({ where: { id: "cn-1", businessId: "biz-1" } });
  });

  it("does not delete when the document is not a credit note", async () => {
    mocks.getInvoiceForOwner.mockResolvedValue({ ...draftCreditNote, type: "INVOICE" });

    const req = { headers: new Headers() } as never;
    const res = await DELETE(req, { params: Promise.resolve({ id: "inv-1" }) });

    expect(res.status).toBe(404);
    expect(mocks.invoiceDelete).not.toHaveBeenCalled();
    expect(mocks.writeAudit).not.toHaveBeenCalled();
  });

  it("does not delete a non-draft credit note", async () => {
    mocks.getInvoiceForOwner.mockResolvedValue({ ...draftCreditNote, status: "ISSUED" });

    const req = { headers: new Headers() } as never;
    const res = await DELETE(req, { params: Promise.resolve({ id: "cn-1" }) });

    expect(res.status).toBe(400);
    expect(mocks.invoiceDelete).not.toHaveBeenCalled();
    expect(mocks.writeAudit).not.toHaveBeenCalled();
  });
});
