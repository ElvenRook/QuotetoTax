/**
 * Minimal structured logging. Zero dependencies — writes one JSON line per
 * call so logs stay greppable and correlate with the `x-request-id` header.
 *
 * Fields whose key looks secret-shaped (password/token/secret/key/credential/
 * authorization/cookie) are redacted to "[redacted]" before serialisation so a
 * careless call site can't leak a credential into Railway logs (audit S-07).
 * Email addresses in operational fields (to/email) are still logged — they are
 * useful for debugging delivery and are covered by retention policies, not
 * redaction.
 */

const SECRET_KEY_RE = /pass|secret|token|credential|authorization|cookie|key$/i;

function redactFields(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = SECRET_KEY_RE.test(k) ? "[redacted]" : v;
  }
  return out;
}

export function log(level: "info" | "warn" | "error", context: string, fields: Record<string, unknown> = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    context,
    ...redactFields(fields),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
