/**
 * Post-authentication destination sanitiser.
 *
 * Only same-site relative paths are allowed, so a crafted `?next=` value can't
 * turn sign-in (or the MFA steps) into an open redirect to a phishing site.
 * Anything else lands on the dashboard.
 */
export function safeNext(value: string | null): string {
  if (!value) return "/dashboard";
  if (!value.startsWith("/")) return "/dashboard";
  if (value.startsWith("//")) return "/dashboard";
  if (value.startsWith("/\\")) return "/dashboard";
  return value;
}
