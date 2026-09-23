/**
 * Shared password complexity policy — single source of truth for server
 * (auth route) and client (sign-up form) validation.
 *
 * Requires at least 3 of 4 character classes:
 * uppercase, lowercase, digits, special characters.
 * Enforced on sign-up and password reset (length is checked separately).
 */
export function validatePasswordComplexity(password: string): string | null {
  let classes = 0;
  if (/[A-Z]/.test(password)) classes++;
  if (/[a-z]/.test(password)) classes++;
  if (/[0-9]/.test(password)) classes++;
  if (/[^A-Za-z0-9]/.test(password)) classes++;
  if (classes < 3) {
    return "Password must contain at least 3 of: uppercase letters, lowercase letters, numbers, and special characters.";
  }
  return null;
}
