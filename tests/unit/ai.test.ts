import { describe, expect, it, vi, beforeEach } from "vitest";
import { z } from "zod";
import { runAiAction, AiValidationError, sanitiseBrief, sanitiseUserText, aiTypeForAction, recordAiGeneration } from "@/server/ai/service";
import { AI_SCHEMAS } from "@/server/ai/schemas";

vi.mock("@/server/ai/provider", () => ({
  chatCompletion: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    aiGeneration: { create: vi.fn().mockResolvedValue({ id: "rec" }) },
  },
}));

vi.mock("@/lib/env", () => ({
  env: { aiApiKey: "test", aiBaseUrl: "https://example.com/v1", aiModel: "test-model" },
  isAiConfigured: () => true,
}));

import { chatCompletion } from "@/server/ai/provider";

describe("AI service — validation gate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("passes a valid quote suggestion through", async () => {
    const payload = {
      title: "Boiler replacement",
      description: "Replace an old combi boiler.",
      lineItems: [
        { category: "LABOUR", description: "Engineer", quantity: 16, unit: "hrs", labourRatePencePerHour: 4500 },
        { category: "MATERIAL", description: "Combi boiler", quantity: 1, unit: "no.", unitCostPence: 150000 },
      ],
    };
    vi.mocked(chatCompletion).mockResolvedValue(JSON.stringify(payload));

    const { output } = await runAiAction("generateQuote", { description: "Replace boiler" }, {});
    const typed = output as z.infer<typeof AI_SCHEMAS.generateQuote>;
    expect(typed.title).toBe("Boiler replacement");
    expect(typed.lineItems).toHaveLength(2);
    expect(typed.lineItems[0].labourRatePencePerHour).toBe(4500);
  });

  it("strips markdown fences from the raw response", async () => {
    vi.mocked(chatCompletion).mockResolvedValue("```json\n{\"lineItems\":[{\"category\":\"MATERIAL\",\"description\":\"Filter\"}]}\n```");
    const { output } = await runAiAction("suggestLineItems", {}, {});
    const typed = output as z.infer<typeof AI_SCHEMAS.suggestLineItems>;
    expect(typed.lineItems).toHaveLength(1);
    expect(typed.lineItems[0].description).toBe("Filter");
  });

  it("recovers JSON wrapped in prose", async () => {
    vi.mocked(chatCompletion).mockResolvedValue('Here is your suggestion:\n{"hazards":[{"hazard":"Falls","whoMightBeHarmed":"Workers","likelihood":"HIGH","severity":"MEDIUM","controls":"Use harnesses"}]}');
    const { output } = await runAiAction("draftRiskAssessment", {}, {});
    const typed = output as z.infer<typeof AI_SCHEMAS.draftRiskAssessment>;
    expect(typed.hazards[0].hazard).toBe("Falls");
  });

  it("rejects out-of-schema output", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(JSON.stringify({ lineItems: [{ category: "MATERIAL", quantity: "ten" }] }));
    await expect(runAiAction("suggestLineItems", {}, {})).rejects.toBeInstanceOf(AiValidationError);
  });

  it("rejects totally invalid JSON", async () => {
    vi.mocked(chatCompletion).mockResolvedValue("this is not json");
    await expect(runAiAction("suggestLineItems", {}, {})).rejects.toBeInstanceOf(AiValidationError);
  });

  it("applies the per-category line-item schema rules", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(
      JSON.stringify({ lineItems: [{ category: "NOT_A_CATEGORY", description: "x" }] }),
    );
    await expect(runAiAction("suggestLineItems", {}, {})).rejects.toBeInstanceOf(AiValidationError);
  });

  it("passes a valid draftSpec through", async () => {
    const payload = {
      tradeType: "Roofing & guttering",
      fields: [
        { key: "roofAreaM2", label: "Roof area", type: "number", unit: "m²", value: 45 },
        { key: "scaffold", label: "Scaffold required", type: "boolean", value: true },
      ],
    };
    vi.mocked(chatCompletion).mockResolvedValue(JSON.stringify(payload));

    const { output } = await runAiAction("draftSpec", { description: "Re-felt a 45m² roof" }, { tradeType: "roofing" });
    const typed = output as z.infer<typeof AI_SCHEMAS.draftSpec>;
    expect(typed.tradeType).toBe("Roofing & guttering");
    expect(typed.fields[0].value).toBe(45);
  });

  it("accepts attributes on suggested line items", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(
      JSON.stringify({
        lineItems: [
          {
            category: "MATERIAL",
            description: "Sockets and cable",
            quantity: 12,
            unit: "points",
            unitCostPence: 7000,
            attributes: [
              { label: "Circuits", value: "3" },
              { label: "Cable length", value: "60 m" },
            ],
          },
        ],
      }),
    );
    const { output } = await runAiAction("suggestLineItems", {}, {});
    const typed = output as z.infer<typeof AI_SCHEMAS.suggestLineItems>;
    expect(typed.lineItems[0].attributes).toEqual([
      { label: "Circuits", value: "3" },
      { label: "Cable length", value: "60 m" },
    ]);
  });

  it("rejects a draftSpec with an unknown field type", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(
      JSON.stringify({
        tradeType: "Roofing",
        fields: [{ key: "area", label: "Area", type: "currency", value: 1 }],
      }),
    );
    await expect(runAiAction("draftSpec", {}, { tradeType: "roofing" })).rejects.toBeInstanceOf(AiValidationError);
  });
});

describe("AI service — sanitisation", () => {
  it("strips control chars and truncates long input", () => {
    const out = sanitiseUserText("a\u0000b".repeat(1000) + "TAIL", 100);
    expect(out).toHaveLength(100);
    expect(out.includes("\u0000")).toBe(false);
  });

  it("santises the brief but keeps structure", () => {
    const brief = sanitiseBrief({
      title: "Job title",
      description: "Long \u0000 description",
      lineItems: [{ description: "line \u0000 item", category: "MATERIAL", quantity: 1, unit: "no." }],
    });
    expect(brief.title).toBe("Job title");
    expect(brief.description).not.toContain("\u0000");
    expect(brief.lineItems?.[0].description).not.toContain("\u0000");
  });
});

describe("AI service — mapping & persistence", () => {
  it("maps actions to the AiGenerationType enum", () => {
    expect(aiTypeForAction("generateQuote")).toBe("GENERATE_QUOTE");
    expect(aiTypeForAction("draftRiskAssessment")).toBe("DRAFT_RISK_ASSESSMENT");
    expect(aiTypeForAction("draftSpec")).toBe("DRAFT_SPEC");
  });

  it("records a successful generation without throwing", async () => {
    await expect(
      recordAiGeneration({
        businessId: "biz",
        userId: "user",
        type: "SUGGEST_LINE_ITEMS",
        prompt: "p",
        rawResponse: "raw",
        validated: "{}",
        status: "SUCCESS",
      }),
    ).resolves.toBeUndefined();
  });
});

describe("AI service — chaser prompt carries real facts", () => {
  beforeEach(() => vi.clearAllMocks());

  function userMessageSent(): string {
    const messages = vi.mocked(chatCompletion).mock.calls[0][0].messages;
    const user = messages.find((m) => m.role === "user");
    return user ? String(user.content) : "";
  }

  it("puts the real invoice and business facts into the draftChaser prompt", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(
      JSON.stringify({
        subject: "Invoice INV-00042 — payment reminder",
        message: "Dear Jo Biggs,\n\nReminder about invoice INV-00042 for £1,250.00.",
        urgency: "REMINDER",
      }),
    );

    await runAiAction(
      "draftChaser",
      {},
      {
        invoiceNumber: "INV-00042",
        outstandingPence: 125000,
        clientName: "Jo Biggs",
        clientIsBusiness: false,
        daysLate: 12,
        dueDate: "2026-08-14",
        businessName: "Acme Roofing Ltd",
        businessPhone: "020 1234 5678",
        businessEmail: "hello@acme.example",
      },
    );

    const prompt = userMessageSent();
    expect(prompt).toContain("Invoice: INV-00042");
    expect(prompt).toContain("Amount outstanding: £1,250.00");
    expect(prompt).toContain("Days late: 12");
    expect(prompt).toContain("Client: Jo Biggs");
    expect(prompt).toContain("consumer (B2C)");
    expect(prompt).toContain("Sender business: Acme Roofing Ltd");
    expect(prompt).toContain("Sender phone: 020 1234 5678");
    expect(prompt).toContain("Sender email: hello@acme.example");
    expect(prompt).toContain("Never invent invoice numbers");
  });

  it("marks a business client as B2B so statutory interest may be referenced", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(
      JSON.stringify({
        subject: "Reminder: invoice INV-00042",
        message: "Dear Acme Partners, invoice INV-00042 remains outstanding.",
        urgency: "SECOND",
      }),
    );

    await runAiAction("draftChaser", {}, { invoiceNumber: "INV-00042", outstandingPence: 50000, clientIsBusiness: true });

    const prompt = userMessageSent();
    expect(prompt).toContain("business (B2B)");
    expect(prompt).toContain("Late Payment of Commercial Debts (Interest) Act 1998");
  });

  it("omits the invoice context entirely when no invoice number is given", async () => {
    vi.mocked(chatCompletion).mockResolvedValue(
      JSON.stringify({ subject: "Reminder", message: "Dear there, please pay.", urgency: "REMINDER" }),
    );

    await runAiAction("draftChaser", {}, {});

    expect(userMessageSent()).not.toContain("Invoice:");
  });
});
