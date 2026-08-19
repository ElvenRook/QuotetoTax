import { env, isAiConfigured } from "@/lib/env";
import { ApiError } from "@/server/errors";
import { retry } from "@/lib/retry";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";

/**
 * OpenAI-compatible chat-completions client.
 *
 * Works against any endpoint that exposes the `POST {baseUrl}/chat/completions`
 * shape: OpenAI, Groq, DeepSeek, Together, local vLLM, Ollama (with
 * OpenAI-compat mode), etc. We only ever ask for JSON, never tool calls, so the
 * surface stays tiny and testable.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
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
  if (!isAiConfigured()) {
    throw new ApiError(
      "AI assistance is not configured. Add OPENAI_API_KEY (and optionally OPENAI_BASE_URL) to continue.",
      503,
    );
  }
}

/** Strip the configured base URL (may contain gateway credentials) from text. */
function redactProviderText(s: string): string {
  return s.replaceAll(env.aiBaseUrl, "<AI_BASE_URL>").slice(0, 300);
}

/**
 * Fail-fast guard for provider outages: after 3 consecutive transient failures
 * the breaker opens for 30s, so a down provider turns into an instant 503
 * instead of a 45s×3 hang per click (and stops queuing provider calls from
 * repeated clicks while it's down). Permanent errors — wrong key, retired model
 * — fail fast already and keep their actionable message, so they don't trip it.
 * In-memory per process — single-instance app.
 */
export const aiBreaker = new CircuitBreaker({ threshold: 3, cooldownMs: 30_000 });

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

/** Lowest-level call: raw text completion via the OpenAI-compatible API. */
export async function chatCompletion(opts: ChatCompletionOptions): Promise<string> {
  assertAiConfigured();

  const body: Record<string, unknown> = {
    model: env.aiModel,
    messages: opts.messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 1200,
  };
  if (opts.responseFormat === "json_object") {
    body.response_format = { type: "json_object" };
  }

  // Retry transient failures (network blips, provider 429/5xx) with backoff.
  // Chat completions are safe to retry: failed requests aren't billed.
  // The circuit breaker wraps the retry: a call that exhausts its retries
  // counts as one failure, and once the breaker opens, further calls fail
  // fast with a 503 instead of hanging through the full retry budget.
  let res: Response;
  try {
    res = await aiBreaker.call(
      () =>
        retry(
          async () => {
            let r: Response;
            try {
              r = await fetch(`${env.aiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${env.aiApiKey}`,
                },
                body: JSON.stringify(body),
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
    if (e instanceof CircuitOpenError) {
      throw new ApiError(
        "The AI service is temporarily unavailable. Please try again in a few minutes.",
        503,
      );
    }
    if (e instanceof RetryableFetchError) {
      throw new ApiError(`Could not reach the AI service. ${redactProviderText(e.message)}`, 502);
    }
    if (e instanceof RetryableHttpError) {
      const responseBody = await e.response.text().catch(() => "");
      let errorCode: string | undefined;
      try {
        errorCode = (JSON.parse(responseBody) as { error?: { code?: string } }).error?.code;
      } catch {
        // not JSON — fall through to the generic error below
      }
      if (errorCode === "model_not_found") {
        throw new ApiError(
          `AI model "${env.aiModel}" was not found — your AI provider may have retired it. ` +
            `Update AI_MODEL in your .env file (see .env.example for current options).`,
          502,
        );
      }
      throw new ApiError(`AI service returned ${e.status}. ${redactProviderText(responseBody)}`, 502);
    }
    throw e;
  }

  const data = (await res.json()) as ChatCompletionResponse;
  if (data.error?.message) {
    throw new ApiError(`AI service error: ${redactProviderText(data.error.message)}`, 502);
  }
  const content = data.choices?.[0]?.message?.content ?? null;
  if (!content) {
    throw new ApiError("AI service returned an empty response.", 502);
  }
  return content;
}
