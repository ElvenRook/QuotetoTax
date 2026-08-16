// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AiPanel } from "@/components/quote/AiPanel";
import type { QuoteDto } from "@/server/quotations";

function quote(overrides: Partial<QuoteDto> = {}): QuoteDto {
  return { id: "q1", title: "Test", lineItems: [], ...overrides } as unknown as QuoteDto;
}

function jsonOk(data: unknown) {
  return { ok: true, headers: { get: () => null }, json: async () => ({ ok: true, data }) };
}

describe("AiPanel AI content review flagging", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("flags AI-drafted text content (scope) with aiWarningsJson", async () => {
    const user = userEvent.setup();
    const onPatch = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url) !== "/api/ai") throw new Error(`Unexpected fetch: ${url}`);
        if (!init || init.method !== "POST") return jsonOk({ configured: true });
        const body = JSON.parse(String(init.body)) as { action: string };
        if (body.action === "draftScope") {
          return jsonOk({
            output: { scopeOfWork: "Replace flat roof", assumptions: ["Access via rear"], exclusions: ["VAT excluded"] },
          });
        }
        return jsonOk({ output: {} });
      }),
    );

    render(<AiPanel quote={quote()} onPatch={onPatch} />);

    await user.click(screen.getByRole("button", { name: /Draft scope of works/ }));
    await waitFor(() => expect(screen.getByText(/AI suggestion/)).toBeTruthy());

    await user.click(screen.getByRole("button", { name: /Use scope/ }));

    await waitFor(() => {
      expect(onPatch).toHaveBeenCalledWith(
        expect.objectContaining({
          scopeOfWork: "Replace flat roof",
          aiWarningsJson: expect.stringContaining("review") as string,
        }),
      );
    });
  });

  it("does not flag line items with aiWarningsJson (they are gated via isConfirmed)", async () => {
    const user = userEvent.setup();
    const onPatch = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url) !== "/api/ai") throw new Error(`Unexpected fetch: ${url}`);
        if (!init || init.method !== "POST") return jsonOk({ configured: true });
        const body = JSON.parse(String(init.body)) as { action: string };
        if (body.action === "suggestLineItems") {
          return jsonOk({
            output: {
              lineItems: [{ description: "Roof felt", quantity: 2, category: "MATERIAL", unitCostPence: 5000 }],
            },
          });
        }
        return jsonOk({ output: {} });
      }),
    );

    render(<AiPanel quote={quote()} onPatch={onPatch} />);

    await user.click(screen.getByRole("button", { name: /Suggest line items/ }));
    await waitFor(() => expect(screen.getByText(/AI suggestion/)).toBeTruthy());

    await user.click(screen.getByRole("button", { name: /Add line items/ }));

    await waitFor(() => {
      expect(onPatch).toHaveBeenCalledWith({ lineItems: expect.any(Array) as unknown[] });
      const patch = onPatch.mock.calls[0][0] as Record<string, unknown>;
      expect(patch).not.toHaveProperty("aiWarningsJson");
    });
  });
});