/**
 * Builds Better Auth's `trustedOrigins` list (audit BS-01).
 *
 * The `http://` twin of `APP_URL` exists only for the dev HTTPS-proxy flow
 * (HTTP :3000 → HTTPS :3001, where the browser may briefly report the HTTP
 * origin). Trusting it in production would hand a plaintext origin a place on
 * the auth CSRF/origin whitelist and the redirect allow-list — so production
 * gets the canonical URL and nothing else. Dev-only extras (LAN origins for
 * mobile testing) are gated the same way, belt-and-braces on top of
 * `getDevLanOrigins()`'s own `NODE_ENV` check.
 */
export function buildTrustedOrigins(
  appUrl: string,
  devOrigins: readonly string[] = [],
  isProduction: boolean = process.env.NODE_ENV === "production",
): string[] {
  const origins: string[] = [appUrl];
  if (!isProduction) {
    const httpVariant = appUrl.replace(/^https:\/\//, "http://");
    if (httpVariant !== appUrl) origins.push(httpVariant);
    origins.push(...devOrigins);
  }
  return [...new Set(origins)];
}
