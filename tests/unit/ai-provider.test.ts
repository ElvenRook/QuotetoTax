import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { ApiError } from "@/server/errors";

vi.mock("@/lib/env", () => ({
  env: {
    aiApiKey: "test-key",
    aiBaseUrl: "https://api.example.ai/v1",
    aiModel: "some/retired-model",
  },
  isAiConfigured: () => true,
}));

import { chatCompletion, aiBreaker } from "@/server/ai/provider";

function mockFetch(status: number, body: string): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(body, { status, headers: { "Content-Type": "application/json" } })),
    ),
  );
}

describe("chatCompletion — provider error handling", () => {
  beforeEach(() => aiBreaker.reset());
  afterEach(() => vi.unstubAllGlobals());

  it("surfaces an actionable message when the provider reports model_not_found", async () => {
    mockFetch(
      404,
      JSON.stringify({
        error: {
          message: "The model `some/retired-model` does not exist or you do not have access to it.",
          type: "invalid_request_error",
          code: "model_not_found",
        },
      }),
    );

    await expect(chatCompletion({ messages: [{ role: "user", content: "hi" }] })).rejects.toMatchObject({
      status: 502,
    });
    await expect(chatCompletion({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      /AI model "some\/retired-model" was not found/,
    );
    await expect(chatCompletion({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      /Update AI_MODEL in your \.env file/,
    );
  });

  it("falls back to the generic error (with redaction) for other failures", async () => {
    mockFetch(500, "upstream exploded");
    await expect(chatCompletion({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      /AI service returned 500/,
    );
  });

  it("redacts the configured base URL from provider errors", async () => {
    mockFetch(
      502,
      JSON.stringify({
        error: {
          message: "detail for https://api.example.ai/v1 hidden gateway",
          code: "other",
        },
      }),
    );
    const err = await chatCompletion({ messages: [{ role: "user", content: "hi" }] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const msg = (err as ApiError).message;
    expect(msg).not.toContain("https://api.example.ai/v1");
    expect(msg).toContain("<AI_BASE_URL>");
  });
});
