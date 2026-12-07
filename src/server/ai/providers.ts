import "server-only";

/**
 * AI Provider Registry with automatic fallback.
 *
 * Supports a chain of OpenAI-compatible providers. When the primary provider
 * fails (rate-limited, down, deprecated model), the next provider in the chain
 * is tried automatically. Falls back to the offline deterministic generator
 * as the last resort.
 *
 * Configuration via AI_PROVIDERS env var (JSON array), or falls back to the
 * legacy OPENAI_API_KEY / OPENAI_BASE_URL / AI_MODEL single-provider setup.
 * OLLAMA_API_KEY additionally joins Ollama Cloud (https://ollama.com/v1) to
 * whichever chain is configured — and is enough on its own.
 */
import { env } from "@/lib/env";

export interface AiProviderConfig {
  /** Human-readable name for logging. */
  name: string;
  /**
   * Wire protocol. Defaults to "openai" (OpenAI-compatible
   * `/chat/completions`, which covers OpenAI, OpenRouter, DeepSeek, Ollama,
   * gateways, ...). "anthropic" uses the native `/v1/messages` shape.
   */
  kind?: "openai" | "anthropic";
  /** OpenAI-compatible base URL, or the Anthropic API origin. */
  baseUrl: string;
  /** API key for this provider. */
  apiKey: string;
  /** Model name to use (e.g. "llama-3.1-8b-instant"). */
  model: string;
  /** Lower = tried first. */
  priority: number;
}

/** In-memory health tracking per provider. */
interface ProviderHealth {
  /** Consecutive transient failures. */
  failures: number;
  /** Timestamp (ms) when the provider was last marked unhealthy. Marked after `failureThreshold` consecutive failures. */
  markedDownAt: number | null;
}

const FAILURE_THRESHOLD = 3;
const RECOVERY_MS = 60_000; // try again after 60s

const health = new Map<string, ProviderHealth>();

function getHealth(name: string): ProviderHealth {
  let h = health.get(name);
  if (!h) {
    h = { failures: 0, markedDownAt: null };
    health.set(name, h);
  }
  return h;
}

export function recordProviderFailure(name: string): void {
  const h = getHealth(name);
  h.failures++;
  if (h.failures >= FAILURE_THRESHOLD) {
    h.markedDownAt = Date.now();
  }
}

export function recordProviderSuccess(name: string): void {
  health.set(name, { failures: 0, markedDownAt: null });
}

function isProviderHealthy(name: string): boolean {
  const h = getHealth(name);
  if (h.markedDownAt === null) return true;
  if (Date.now() - h.markedDownAt > RECOVERY_MS) {
    // Recovery window elapsed — allow a probe request.
    h.markedDownAt = null;
    h.failures = 0;
    return true;
  }
  return false;
}

/**
 * Build the provider chain from env vars.
 *
 * Priority order (extra providers are appended after any configured chain, so
 * existing chains keep their exact order; on its own one becomes the chain):
 * 1. AI_PROVIDERS JSON array (if set; optional `kind: "anthropic"`)
 * 2. Legacy single-provider OPENAI_API_KEY / OPENAI_BASE_URL / AI_MODEL
 * 3. Ollama Cloud - OLLAMA_API_KEY (https://ollama.com/v1), model
 *    OLLAMA_MODEL or phi4-mini (local tag; set OLLAMA_MODEL to a cloud model
 *    when using Ollama Cloud)
 * 4. Anthropic - ANTHROPIC_API_KEY (native /v1/messages), model
 *    ANTHROPIC_MODEL or claude-3-5-haiku-latest
 * 5. Empty array (offline-only mode)
 */
export function getProviderChain(): AiProviderConfig[] {
  const raw = process.env.AI_PROVIDERS?.trim();
  let chain: AiProviderConfig[] | null = null;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        chain = (parsed as Array<Partial<AiProviderConfig>>)
          .filter((p) => p.baseUrl && p.apiKey && p.model)
          .map((p, i): AiProviderConfig => ({
            name: p.name ?? `provider-${i + 1}`,
            kind: p.kind === "anthropic" ? "anthropic" : "openai",
            baseUrl: p.baseUrl!.replace(/\/$/, ""),
            apiKey: p.apiKey!,
            model: p.model!,
            priority: p.priority ?? i + 1,
          }))
          .sort((a, b) => a.priority - b.priority);
      }
    } catch {
      // Malformed JSON - fall through to legacy.
    }
  }

  // Legacy single-provider fallback.
  if (chain === null && env.aiApiKey) {
    chain = [
      {
        name: "default",
        kind: "openai",
        baseUrl: env.aiBaseUrl.replace(/\/$/, ""),
        apiKey: env.aiApiKey,
        model: env.aiModel,
        priority: 1,
      },
    ];
  }

  // Ollama Cloud - joined next to whatever is configured (tried last; sole
  // provider when it is the only key present).
  const ollamaApiKey = process.env.OLLAMA_API_KEY?.trim();
  if (ollamaApiKey) {
    const nextPriority = chain && chain.length > 0 ? Math.max(...chain.map((p) => p.priority)) + 1 : 1;
    chain = [
      ...(chain ?? []),
      {
        name: "ollama-cloud",
        kind: "openai",
        baseUrl: "https://ollama.com/v1",
        apiKey: ollamaApiKey,
        model: process.env.OLLAMA_MODEL?.trim() || "phi4-mini",
        priority: nextPriority,
      },
    ];
  }

  // Anthropic - native /v1/messages API (not OpenAI-compatible).
  const anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicApiKey) {
    const nextPriority = chain && chain.length > 0 ? Math.max(...chain.map((p) => p.priority)) + 1 : 1;
    chain = [
      ...(chain ?? []),
      {
        name: "anthropic",
        kind: "anthropic",
        baseUrl: (process.env.ANTHROPIC_BASE_URL?.trim() || "https://api.anthropic.com").replace(/\/$/, ""),
        apiKey: anthropicApiKey,
        model: process.env.ANTHROPIC_MODEL?.trim() || "claude-3-5-haiku-latest",
        priority: nextPriority,
      },
    ];
  }

  return chain ?? [];
}

/** Check if any provider is configured (or legacy single-provider). */
export function hasConfiguredProviders(): boolean {
  return getProviderChain().length > 0;
}

/** Get the first healthy provider, or null if all are down. */
export function getNextHealthyProvider(): AiProviderConfig | null {
  const chain = getProviderChain();
  for (const p of chain) {
    if (isProviderHealthy(p.name)) return p;
  }
  return null;
}

/** Reset all provider health state (exported for tests). */
export function resetProviderHealth(): void {
  health.clear();
}
