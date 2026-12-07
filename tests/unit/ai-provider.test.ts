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

// providers.ts reads process.env.AI_PROVIDERS directly for the chain
const originalProviders = process.env.AI_PROVIDERS;
const originalAnthropic = {
  apiKey: process.env.ANTHROPIC_API_KEY,
  model: process.env.ANTHROPIC_MODEL,
  baseUrl: process.env.ANTHROPIC_BASE_URL,
};

// Keep these suites independent of any real Anthropic key in the local .env
// (otherwise they join the provider chain and change its length/order).
beforeEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_MODEL;
  delete process.env.ANTHROPIC_BASE_URL;
});
afterEach(() => {
  const restore = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };
  restore("ANTHROPIC_API_KEY", originalAnthropic.apiKey);
  restore("ANTHROPIC_MODEL", originalAnthropic.model);
  restore("ANTHROPIC_BASE_URL", originalAnthropic.baseUrl);
});

import { chatCompletion, resetProviderState } from "@/server/ai/provider";
import { getProviderChain } from "@/server/ai/providers";

function mockFetch(status: number, body: string): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(body, { status, headers: { "Content-Type": "application/json" } })),
    ),
  );
}

describe("chatCompletion — provider error handling", () => {
  beforeEach(() => {
    resetProviderState();
    // Set AI_PROVIDERS to empty so the legacy path (from env mock) is used
    process.env.AI_PROVIDERS = "";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalProviders === undefined) {
      delete process.env.AI_PROVIDERS;
    } else {
      process.env.AI_PROVIDERS = originalProviders;
    }
  });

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
      /Update AI_PROVIDERS or AI_MODEL in your \.env file/,
    );
  });

  it("falls back to the generic error (with redaction) for other failures", async () => {
    mockFetch(500, "upstream exploded");
    await expect(chatCompletion({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      /AI providers returned errors.*upstream exploded/,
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

describe("getProviderChain — Ollama Cloud", () => {
  const savedOllamaKey = process.env.OLLAMA_API_KEY;
  const savedOllamaModel = process.env.OLLAMA_MODEL;
  const savedAiProviders = process.env.AI_PROVIDERS;

  beforeEach(() => {
    resetProviderState();
    process.env.AI_PROVIDERS = "";
    process.env.OLLAMA_API_KEY = "test-ollama-key";
    delete process.env.OLLAMA_MODEL;
  });
  afterEach(() => {
    if (savedOllamaKey === undefined) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = savedOllamaKey;
    if (savedOllamaModel === undefined) delete process.env.OLLAMA_MODEL;
    else process.env.OLLAMA_MODEL = savedOllamaModel;
    if (savedAiProviders === undefined) delete process.env.AI_PROVIDERS;
    else process.env.AI_PROVIDERS = savedAiProviders;
  });

  it("appends ollama-cloud after the legacy provider with the phi4-mini default", () => {
    const chain = getProviderChain();
    expect(chain).toHaveLength(2);
    expect(chain[0]).toMatchObject({ name: "default", priority: 1 });
    expect(chain[1]).toMatchObject({
      name: "ollama-cloud",
      baseUrl: "https://ollama.com/v1",
      apiKey: "test-ollama-key",
      model: "phi4-mini",
      priority: 2,
    });
  });

  it("appends after an AI_PROVIDERS chain, preserving order, and honours OLLAMA_MODEL", () => {
    process.env.AI_PROVIDERS = JSON.stringify([
      { name: "primary", baseUrl: "https://a.example/v1", apiKey: "k", model: "m", priority: 1 },
    ]);
    process.env.OLLAMA_MODEL = "beam:cloud";
    const chain = getProviderChain();
    expect(chain.map((p) => p.name)).toEqual(["primary", "ollama-cloud"]);
    expect(chain[1].model).toBe("beam:cloud");
    expect(chain[1].priority).toBe(2);
  });
});
