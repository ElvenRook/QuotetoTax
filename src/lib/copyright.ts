/**
 * Canonical copyright line — single source of truth for every surface
 * (auth screens, legal pages, Settings, transactional emails, help center).
 *
 * The year is deliberately static: a dynamic `new Date().getFullYear()`
 * would hydration-mismatch on pre-rendered pages across a New Year boundary
 * and makes tests non-deterministic. Bump the year each January here only.
 */
export const COPYRIGHT_YEAR = 2026;
export const COPYRIGHT_HOLDER = "QuotetoTax.com";
export const COPYRIGHT_NOTICE = `© ${COPYRIGHT_YEAR} ${COPYRIGHT_HOLDER}. All rights reserved.`;
