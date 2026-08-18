/**
 * Minimal retry-with-backoff helper for external calls (AI provider, SMTP).
 * Exponential backoff with per-attempt jitter (±50%) so retries don't herd.
 * Plain module — no dependencies, fully testable.
 */

export interface RetryOptions {
  /** Total attempts including the first call (default 3). */
  attempts?: number;
  /** Base delay before the first retry (default 200ms). */
  baseDelayMs?: number;
  /** Ceiling for the backoff delay (default 5000ms). */
  maxDelayMs?: number;
  /** Decide whether an error deserves another attempt (default: always true). */
  isRetryable?: (error: unknown) => boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const base = Math.max(1, opts.baseDelayMs ?? 200);
  const max = Math.max(base, opts.maxDelayMs ?? 5000);
  const isRetryable = opts.isRetryable ?? (() => true);

  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (i === attempts - 1 || !isRetryable(e)) throw e;
      const backoff = Math.min(max, base * 2 ** i);
      const jitter = Math.round(backoff * (0.5 + Math.random() * 0.5));
      await sleep(jitter);
    }
  }
  throw lastError;
}