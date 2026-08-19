/**
 * Minimal circuit breaker for external dependencies (AI provider, SMTP).
 *
 * Where `retry` absorbs transient blips, the breaker fail-fasts through a
 * sustained outage: after `threshold` consecutive failed calls it opens and
 * every further call throws `CircuitOpenError` immediately — no timeouts, no
 * retries, no queued provider calls — until the cooldown elapses. Then it lets
 * a single probe through (half-open): success closes and resets the breaker,
 * failure re-opens it for another cooldown.
 *
 * State is in-memory per process — fine for a single instance; like the
 * behavioural guard, a multi-instance deploy would move this to a shared KV.
 * Plain module — no dependencies, fully testable.
 */

/** Thrown when the breaker is open and the call was skipped (fail-fast). */
export class CircuitOpenError extends Error {
  readonly retryInMs: number;

  constructor(retryInMs: number, message = "Service temporarily unavailable — please try again shortly.") {
    super(message);
    this.name = "CircuitOpenError";
    this.retryInMs = retryInMs;
  }
}

export interface CircuitBreakerOptions {
  /** Consecutive failures before the breaker opens (default 3). */
  threshold?: number;
  /** How long the breaker stays open before probing again (default 30s). */
  cooldownMs?: number;
}

type State = "closed" | "open" | "half-open";

export class CircuitBreaker {
  private readonly threshold: number;
  private readonly cooldownMs: number;
  private failures = 0;
  private openedAt = 0;
  private state: State = "closed";

  constructor(opts: CircuitBreakerOptions = {}) {
    this.threshold = Math.max(1, opts.threshold ?? 3);
    this.cooldownMs = Math.max(1, opts.cooldownMs ?? 30_000);
  }

  get isOpen(): boolean {
    return this.state !== "closed";
  }

  /** Reset to a clean closed state (used by tests and config changes). */
  reset(): void {
    this.failures = 0;
    this.openedAt = 0;
    this.state = "closed";
  }

  /** Record a success — closes the breaker and resets the failure count. */
  onSuccess(): void {
    this.failures = 0;
    this.state = "closed";
    this.openedAt = 0;
  }

  /** Record a failure — opens the breaker once the threshold is reached. */
  onFailure(): void {
    this.failures += 1;
    if (this.failures >= this.threshold) {
      this.state = "open";
      this.openedAt = Date.now();
    }
  }

  /**
   * Run `fn` guarded by the breaker:
   *  - open        → throw CircuitOpenError without calling `fn`
   *  - half-open   → let exactly one probe through
   *  - closed      → call `fn` and track the outcome
   *
   * `countsAsFailure` decides which thrown errors increment the failure count
   * (default: every error). Permanent errors — wrong API key, bad config — fail
   * fast anyway and carry a more useful message than the breaker's generic
   * "temporarily unavailable", so callers typically classify those as NOT
   * counting, letting the breaker stay shut and the real error surface.
   */
  async call<T>(fn: () => Promise<T>, countsAsFailure: (error: unknown) => boolean = () => true): Promise<T> {
    if (this.state === "open") {
      const sinceOpened = Date.now() - this.openedAt;
      if (sinceOpened < this.cooldownMs) {
        throw new CircuitOpenError(this.cooldownMs - sinceOpened);
      }
      this.state = "half-open";
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (e) {
      if (countsAsFailure(e)) this.onFailure();
      throw e;
    }
  }
}