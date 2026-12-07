import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/errors";

vi.mock("@/lib/env", () => ({
  env: {
    aiApiKey: "", // no legacy OpenAI provider - keep the chain Anthropic-only
    aiBaseUrl: "https://api.openai.com/v1",
    aiModel: "gpt-4o-mini",
  },
  isAiConfigured: () => true,
}));

const savedProviders = process.env.AI_PROVIDERS;
const savedKey = process.env.ANTHROPIC_API_KEY;
const savedModel = process.env.ANTHROPIC_MODEL;
const savedBaseUrl = process.env.ANTHROPIC_BASE_URL;

import { chatCompletion, resetProviderState } from "@/server/ai/provider";
import { getProviderChain } from "@/server/ai/providers";

function mockJson(status: number, value: unknown) {
  const fetchMock = vi.fn().mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(value), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>) {
  const init = fetchMock.mock.calls[0][1] as RequestInit;
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

describe("Anthropic provider", () => {
  beforeEach(() => {
    resetProviderState();
    process.env.AI_PROVIDERS = "";
    process.env.ANTHROPIC_API_KEY = "test-anthropic-key";
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.ANTHROPIC_BASE_URL;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore("AI_PROVIDERS", savedProviders);
    restore("ANTHROPIC_API_KEY", savedKey);
    restore("ANTHROPIC_MODEL", savedModel);
    restore("ANTHROPIC_BASE_URL", savedBaseUrl);
  });

  it("is appended to the provider chain with the native kind and default model", () => {
    const chain = getProviderChain();
    expect(chain).toHaveLength(1);
    expect(chain[0]).toMatchObject({
      name: "anthropic",
      kind: "anthropic",
      baseUrl: "https://api.anthropic.com",
      apiKey: "test-anthropic-key",
      model: "claude-3-5-haiku-latest",
      priority: 1,
    });
  });

  it("calls /v1/messages with x-api-key and maps system + JSON mode", async () => {
    const fetchMock = mockJson(200, { content: [{ type: "text", text: '{"ok":true}' }] });

    const out = await chatCompletion({
      messages: [
        { role: "system", content: "Be terse." },
        { role: "user", content: "hi" },
      ],
      responseFormat: "json_object",
    });

    expect(out).toBe('{"ok":true}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/messages");

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-anthropic-key");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    expect(headers.Authorization).toBeUndefined();

    const body = sentBody(fetchMock);
    expect(body.model).toBe("claude-3-5-haiku-latest");
    expect(String(body.system)).toContain("Be terse.");
    expect(String(body.system)).toContain("single valid JSON object");
    expect(body.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  it("converts data-URL images into Anthropic base64 image blocks", async () => {
    const fetchMock = mockJson(200, { content: [{ type: "text", text: "seen" }] });

    await chatCompletion({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "What is this?" },
            { type: "image_url", image_url: { url: "data:image/png;base64,QUJD" } },
          ],
        },
      ],
    });

    const body = sentBody(fetchMock);
    expect(body.messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "What is this?" },
          { type: "image", source: { type: "base64", media_type: "image/png", data: "QUJD" } },
        ],
      },
    ]);
  });

  it("reports a retired model using Anthropic's not_found_error shape", async () => {
    mockJson(404, {
      type: "error",
      error: { type: "not_found_error", message: "model: claude-retired" },
    });

    const err = await chatCompletion({ messages: [{ role: "user", content: "hi" }] }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toMatch(/was not found/);
  });
});
