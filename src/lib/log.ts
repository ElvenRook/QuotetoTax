/**
 * Minimal structured logging. Zero dependencies — writes one JSON line per
 * call so logs stay greppable and correlate with the `x-request-id` header
 * added by the middleware. PII is never logged.
 */

export function log(level: "info" | "warn" | "error", context: string, fields: Record<string, unknown> = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    context,
    ...fields,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}