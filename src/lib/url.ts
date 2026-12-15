/**
 * True only for absolute `http(s)` URLs.
 *
 * `z.url()` accepts any WHATWG-valid scheme (including `javascript:`), so
 * anything rendered as an `href`/`src` must be narrowed to http(s) explicitly.
 * Returns a type guard so callers can drop the value from a nullable field.
 */
export function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * True only when an http(s) URL can plausibly be opened by someone else — i.e.
 * not loopback, a private/LAN address, link-local, or a `.local` name. Emails
 * must never carry a payment link the recipient's phone cannot reach.
 */
export function isPubliclyReachableUrl(value: string | null | undefined): boolean {
  if (!isHttpUrl(value)) return false;
  let host: string;
  try {
    host = new URL(value).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return false;
  }
  if (!host) return false;
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa")) return false;
  if (host === "::1" || host === "0.0.0.0" || host === "::") return false;
  // IPv6 ULA (fc00::/7) and link-local (fe80::/10)
  if (host.includes(":")) {
    if (/^f[cd]/.test(host) || /^fe8|^fe9|^fea|^feb/.test(host)) return false;
    return true;
  }
  const octets = host.split(".").map((part) => Number(part));
  if (octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
    return true;
  }
  // Single-label hostnames (e.g. "myserver") resolve only on a local network.
  return host.includes(".");
}
