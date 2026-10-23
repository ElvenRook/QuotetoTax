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

export function assertAiConfigured(): void {
  if (!hasConfiguredProviders()) {
    throw new ApiError(
      "AI assistance is not configured. Add OLLAMA_API_KEY (or AI_PROVIDERS / OPENAI_API_KEY) to your .env file.",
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

/** Try a single provider — returns content string or throws. */
async function tryProvider(
  provider: AiProviderConfig,
  body: Record<string, unknown>,
): Promise<string> {
  const breaker = getBreaker(provider.name);

  let res: Response;
  try {
    res = await breaker.call(
      () =>
        retry(
          async () => {
            let r: Response;
            try {
              r = await fetch(`${provider.baseUrl}/chat/completions`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${provider.apiKey}`,
                },
                body: JSON.stringify({ ...body, model: provider.model }),
                signal: AbortSignal.timeout(45_000),
              });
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

  const body: Record<string, unknown> = {
    messages: opts.messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 1200,
  };
  if (opts.responseFormat === "json_object") {
    body.response_format = { type: "json_object" };
  }

  // Collect all available providers for this attempt.
  const tried: Array<{ name: string; baseUrl: string }> = [];
  let lastError: unknown;

  // Try up to 3 different providers.
  for (let attempt = 0; attempt < 3; attempt++) {
    const provider = getNextHealthyProvider();
    if (!provider) break;

    tried.push({ name: provider.name, baseUrl: provider.baseUrl });
    try {
      return await tryProvider(provider, body);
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
    try {
      errorCode = (JSON.parse(rawBody) as { error?: { code?: string } }).error?.code;
    } catch {
      // not JSON
    }
    if (errorCode === "model_not_found") {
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
