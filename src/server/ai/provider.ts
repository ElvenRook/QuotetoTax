import "server-only";

import { ApiError } from "@/server/errors";
import { retry } from "@/lib/retry";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";
import {
  getNextHealthyProvider,
  recordProviderFailure,
  recordProviderSuccess,
  hasConfiguredProviders,
  resetProviderHealth,
  type AiProviderConfig,
} from "./providers";

/**
 * OpenAI-compatible chat-completions client with automatic provider fallback.
 *
 * Supports a chain of providers (configured via AI_PROVIDERS env var). When the
 * primary provider fails (rate-limited, down, deprecated model), the next provider
 * in the chain is tried automatically. Falls back to the offline deterministic
 * generator as the last resort (handled by the route layer).
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type: string; text?: string; image_url?: { url: string; detail?: string } }>;
}

export interface ChatCompletionOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: "json_object";
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
}

interface AnthropicResponse {
  content?: Array<{ type?: string; text?: string }>;
  error?: { type?: string; message?: string };
}

export function assertAiConfigured(): void {
  if (!hasConfiguredProviders()) {
    throw new ApiError(
      "AI assistance is not configured. Add a provider key (OPENAI_API_KEY, ANTHROPIC_API_KEY or OLLAMA_API_KEY) or an AI_PROVIDERS list to your .env file.",
      503,
    );
  }
}

/** Strip provider base URL (may contain gateway credentials) from text. */
function redactProviderText(s: string, baseUrl: string): string {
  return s.replaceAll(baseUrl, "<AI_BASE_URL>").slice(0, 300);
}

/**
 * Fail-fast guard per provider: after 3 consecutive transient failures
 * the provider is skipped for 60s. In-memory per process.
 */
const providerBreakers = new Map<string, CircuitBreaker>();

function getBreaker(name: string): CircuitBreaker {
  let b = providerBreakers.get(name);
  if (!b) {
    b = new CircuitBreaker({ threshold: 3, cooldownMs: 30_000 });
    providerBreakers.set(name, b);
  }
  return b;
}

/** Transient AI failures worth tripping the breaker: network blips, 429, 5xx. */
function isTransientAiError(e: unknown): boolean {
  return (
    e instanceof RetryableFetchError ||
    (e instanceof RetryableHttpError && (e.status === 429 || e.status >= 500))
  );
}

/** Tagged errors so the retry policy can tell transient failures from permanent ones. */
class RetryableFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableFetchError";
  }
}

class RetryableHttpError extends Error {
  readonly status: number;
  readonly response: Response;
  constructor(status: number, response: Response) {
    super(`HTTP ${status}`);
    this.name = "RetryableHttpError";
    this.status = status;
    this.response = response;
  }
}

/**
 * Anthropic content block (native /v1/messages shape). Data-URL images from the
 * vision endpoints are converted to base64 blocks; remote URLs pass through.
 */
type AnthropicContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "image"; source: { type: "url"; url: string } };

function anthropicImageBlock(url: string): AnthropicContentBlock | null {
  if (!url) return null;
  if (url.startsWith("data:")) {
    const match = /^data:([^;]+);base64,(.+)$/s.exec(url);
    if (!match) return null;
    return { type: "image", source: { type: "base64", media_type: match[1], data: match[2] } };
  }
  return { type: "image", source: { type: "url", url } };
}

/**
 * Convert our provider-neutral messages to Anthropic's request shape.
 *
 * Anthropic takes the system prompt as a top-level `system` string and only
 * accepts `user` / `assistant` turns. JSON output is requested with an
 * instruction because Anthropic's API has no `response_format` equivalent.
 */
function toAnthropicMessages(
  messages: ChatMessage[],
  responseFormat?: "json_object",
): {
  system: string | undefined;
  messages: Array<{ role: "user" | "assistant"; content: string | AnthropicContentBlock[] }>;
} {
  let system = "";
  const mapped: Array<{ role: "user" | "assistant"; content: string | AnthropicContentBlock[] }> = [];

  for (const message of messages) {
    if (message.role === "system") {
      const text =
        typeof message.content === "string"
          ? message.content
          : message.content.map((part) => part.text ?? "").join("\n");
      if (text.trim()) system = system ? `${system}\n\n${text}` : text;
      continue;
    }
    if (typeof message.content === "string") {
      mapped.push({ role: message.role, content: message.content });
      continue;
    }
    const blocks = message.content
      .map((part) =>
        part.type === "image_url"
          ? anthropicImageBlock(part.image_url?.url ?? "")
          : part.text
            ? ({ type: "text", text: part.text } as const)
            : null,
      )
      .filter((block): block is AnthropicContentBlock => block !== null);
    if (blocks.length > 0) mapped.push({ role: message.role, content: blocks });
  }

  if (responseFormat === "json_object") {
    const instruction =
      "Respond with a single valid JSON object and nothing else (no markdown fences, no commentary).";
    system = system ? `${system}\n\n${instruction}` : instruction;
  }

  return { system: system || undefined, messages: mapped };
}

function buildOpenAiRequest(
  provider: AiProviderConfig,
  opts: ChatCompletionOptions,
): { url: string; init: RequestInit } {
  const body: Record<string, unknown> = {
    model: provider.model,
    messages: opts.messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 1200,
  };
  if (opts.responseFormat === "json_object") {
    body.response_format = { type: "json_object" };
  }
  return {
    url: `${provider.baseUrl}/chat/completions`,
    init: {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    },
  };
}

function buildAnthropicRequest(
  provider: AiProviderConfig,
  opts: ChatCompletionOptions,
): { url: string; init: RequestInit } {
  const { system, messages } = toAnthropicMessages(opts.messages, opts.responseFormat);
  const body: Record<string, unknown> = {
    model: provider.model,
    messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 1200,
  };
  if (system) body.system = system;
  // Tolerate a base URL that already ends in /v1.
  const origin = provider.baseUrl.replace(/\/v1$/, "");
  return {
    url: `${origin}/v1/messages`,
    init: {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": provider.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    },
  };
}

/** Try a single provider - returns content string or throws. */
async function tryProvider(
  provider: AiProviderConfig,
  opts: ChatCompletionOptions,
): Promise<string> {
  const breaker = getBreaker(provider.name);

  let res: Response;
  try {
    res = await breaker.call(
      () =>
        retry(
          async () => {
            const request =
              provider.kind === "anthropic"
                ? buildAnthropicRequest(provider, opts)
                : buildOpenAiRequest(provider, opts);
            let r: Response;
            try {
              r = await fetch(request.url, request.init);
            } catch (e) {
              throw new RetryableFetchError(e instanceof Error ? e.message : "fetch failed");
            }
            if (!r.ok) throw new RetryableHttpError(r.status, r);
            return r;
          },
          {
            attempts: 3,
            baseDelayMs: 400,
            maxDelayMs: 4000,
            isRetryable: isTransientAiError,
          },
        ),
      isTransientAiError,
    );
  } catch (e) {
    // Record failure for fallback chain health tracking.
    if (isTransientAiError(e)) {
      recordProviderFailure(provider.name);
    }
    throw e;
  }

  if (provider.kind === "anthropic") {
    const data = (await res.json()) as AnthropicResponse;
    if (data.error?.message) {
      throw new ApiError(`AI service error: ${redactProviderText(data.error.message, provider.baseUrl)}`, 502);
    }
    const content = (data.content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("\n")
      .trim();
    if (!content) {
      throw new ApiError("AI service returned an empty response.", 502);
    }
    recordProviderSuccess(provider.name);
    return content;
  }

  const data = (await res.json()) as ChatCompletionResponse;
  if (data.error?.message) {
    throw new ApiError(`AI service error: ${redactProviderText(data.error.message, provider.baseUrl)}`, 502);
  }
  const content = data.choices?.[0]?.message?.content ?? null;
  if (!content) {
    throw new ApiError("AI service returned an empty response.", 502);
  }
  recordProviderSuccess(provider.name);
  return content;
}

/**
 * Lowest-level call: try providers in priority order with automatic fallback.
 *
 * Flow:
 * 1. Get next healthy provider from the registry
 * 2. Try it with retry + circuit breaker
 * 3. If it fails with a transient error, mark it down and try the next provider
 * 4. If all providers fail, throw with the last error
 */
export async function chatCompletion(opts: ChatCompletionOptions): Promise<string> {
  assertAiConfigured();

  // Collect all available providers for this attempt.
  const tried: Array<{ name: string; baseUrl: string }> = [];
  let lastError: unknown;

  // Try up to 3 different providers.
  for (let attempt = 0; attempt < 3; attempt++) {
    const provider = getNextHealthyProvider();
    if (!provider) break;

    tried.push({ name: provider.name, baseUrl: provider.baseUrl });
    try {
      return await tryProvider(provider, opts);
    } catch (e) {
      lastError = e;

      // CircuitOpenError means the individual provider's breaker is open —
      // try the next one. RetryableFetch/Http errors also trigger fallback.
      if (e instanceof CircuitOpenError || e instanceof RetryableFetchError || e instanceof RetryableHttpError) {
        continue;
      }
      // Permanent errors (bad key, retired model) — don't try other providers,
      // surface the actionable message.
      throw e;
    }
  }

  // All providers exhausted — surface the last error.
  if (lastError instanceof CircuitOpenError) {
    throw new ApiError(
      "All AI providers are temporarily unavailable. Please try again in a few minutes.",
      503,
    );
  }
  if (lastError instanceof RetryableFetchError) {
    throw new ApiError(
      `Could not reach any AI provider. Tried: ${tried.map((t) => t.name).join(", ")}. ${lastError.message}`,
      502,
    );
  }
  if (lastError instanceof RetryableHttpError) {
    const rawBody = await lastError.response.text().catch(() => "");
    let errorCode: string | undefined;
    let errorType: string | undefined;
    try {
      const parsed = JSON.parse(rawBody) as { error?: { code?: string; type?: string } };
      errorCode = parsed.error?.code;
      errorType = parsed.error?.type;
    } catch {
      // not JSON
    }
    // OpenAI uses code "model_not_found"; Anthropic reports a not_found_error
    // whose message names the model.
    const modelMissing =
      errorCode === "model_not_found" ||
      (errorType === "not_found_error" && /model/i.test(rawBody));
    if (modelMissing) {
      // Try to extract the model name from the error message
      const modelMatch = rawBody.match(/model[`"']?\s*[:=]?\s*[`"']?([^`"'\s,.]+)/i);
      const modelName = modelMatch?.[1] ?? "unknown";
      throw new ApiError(
        `AI model "${modelName}" was not found — your AI provider may have retired it. ` +
          `Update AI_PROVIDERS or AI_MODEL in your .env file (see .env.example for current options).`,
        502,
      );
    }
    // Redact base URLs from all tried providers before surfacing the error body.
    let redactedBody = rawBody;
    for (const t of tried) {
      redactedBody = redactProviderText(redactedBody, t.baseUrl);
    }
    throw new ApiError(
      `All AI providers returned errors. Tried: ${tried.map((t) => t.name).join(", ")}. ${redactedBody.slice(0, 200)}`,
      502,
    );
  }
  // Catch-all for any other errors
  throw new ApiError(
    `AI provider error: ${lastError instanceof Error ? lastError.message : "unknown error"}`,
    502,
  );
}

/**
 * Reset all provider circuit breakers and health state. Exported for tests only.
 */
export function resetProviderState(): void {
  for (const b of providerBreakers.values()) {
    b.reset();
  }
  resetProviderHealth();
}
