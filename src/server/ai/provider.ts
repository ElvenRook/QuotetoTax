import { env, isAiConfigured } from "@/lib/env";
import { ApiError } from "@/server/errors";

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

  let res: Response;
  try {
    res = await fetch(`${env.aiBaseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.aiApiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (e) {
    throw new ApiError(
      `Could not reach the AI service. ${redactProviderText(e instanceof Error ? e.message : "")}`,
      502,
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let errorCode: string | undefined;
    try {
      errorCode = (JSON.parse(body) as { error?: { code?: string } }).error?.code;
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
    throw new ApiError(`AI service returned ${res.status}. ${redactProviderText(body)}`, 502);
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
