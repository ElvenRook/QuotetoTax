# Quotation Master — Agent Instructions

## Quick Reference

| Task | Command |
|------|---------|
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Test (once) | `npm run test` |
| Test (watch) | `npm run test:watch` |
| DB migrate | `npm run db:migrate` |
| DB push | `npm run db:push` |
| DB seed | `npm run db:seed` |

**Recommended order:** `lint → typecheck → test → build`

---

## Architecture Notes

- **Framework:** Next.js 15 (App Router, Turbopack), React 19, TypeScript strict
- **Auth:** Better Auth with Prisma adapter, cookie prefix `qm`, 30-day sessions
- **Database:** Prisma + SQLite (dev), PostgreSQL ready via `DATABASE_URL`
- **Styling:** Tailwind CSS v4, `@tailwindcss/postcss`
- **PDF:** `@react-pdf/renderer`; **Email:** nodemailer + Gmail SMTP
- **Testing:** Vitest (node env), tests in `tests/unit/**/*.test.{ts,tsx}`
- **Path alias:** `@/*` → `./src/*`
- **Dev login (seed):** `owner@example.com` / `Passw0rd!x`

---

## Critical Conventions

**Money handling** (enforced in Prisma schema & calc engine):
- All monetary values = **integer pence** (`BigInt` in DB, `bigint` in TS)
- Percentages = **basis points** (1% = 100bp, stored as `Int`)
- **Never use floats** for money anywhere

**Money & percent inputs** (`src/components/ui/inputs.tsx`):
- Use `MoneyInput` (`valuePence`/`onChange(pence)`) and `PercentInput` (`valueBp`/`onChange(bp)`) for all money/percent fields — they are **buffered**: they hold loose text while typing and parse on blur (`parsePence`, `parsePercentToBp`)
- `MoneyInput` displays via `penceToInputString` (2000p → "20.00"); display logic lives in `src/lib/money.ts` — don't render raw pence
- Never wire a controlled `value`/`onChange` string straight to a money field (creates a 0.00 feedback loop)

**Auth & middleware:**
- Protected routes: `/dashboard`, `/quotations`, `/clients`, `/settings`, `/onboarding`
- Auth routes redirect to `/dashboard` if already signed in
- Middleware reads `qm` session cookie via `better-auth/cookies`

**Mobile & responsive:**
- App shell flips at `lg` (1024px): desktop sidebar ≥1024, mobile top bar + bottom tab nav <1024
- Root layout exports `viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" }` — **keep `viewportFit: "cover"`** or iOS safe-area insets (`env(safe-area-inset-*)`) report 0
- Bottom tab nav uses `pb-[env(safe-area-inset-bottom)]`; mobile top bar uses `pt-[env(safe-area-inset-top)]` with `min-h-14`
- Touch targets: **≥44px** (WCAG 2.5.5). Bump icon/row actions to `size-11`/`h-11`; primary buttons to `size="md"` (Button `sm` = 36px is for dense desktop only)
- No HTML tables on page (lists use flex/`truncate`/`min-w-0`); forms collapse to `grid-cols-1` at base, expand at `sm`/`md`/`lg`

**Server structure:**
- `src/server/` — server-only modules (db, auth, API routes, business logic)
- `src/lib/` — shared utilities (calc, validators, env, format)
- `src/components/` — React components (ui, quote, layout)
- API utilities in `src/server/api-utils.ts`: `jsonOk`, `jsonError`, `handleApiError`

**Environment:**
- Required: `BETTER_AUTH_SECRET` (generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`)
- Optional: `DATABASE_URL`, `APP_URL`, AI keys, Gmail SMTP, `WEBHOOK_SECRET`
- Copy `.env.example` → `.env` and fill in

---

## Build & Dev Gotchas

1. **Never `npm run build` while the dev server is running** (Turbopack + `.next` conflict). Stop dev → delete `.next` → build → restart dev.
2. **Quote numbering** uses `Business.quoteSeq` + `BusinessSettings.quoteNumberFormat` (default `QT-{SEQ:5}-{YYYY}`)
3. **Prisma client singleton** in `src/server/db.ts` — reuse across hot reloads
4. **Better Auth tables** must keep exact names/shapes for Prisma adapter (see schema comments)

---

## Testing Notes

- `vitest.config.ts`: node env, `@` alias, setup file imports `@testing-library/jest-dom/vitest`
- Test timeout: 30s, hook timeout: 60s
- Calculation tests in `tests/unit/calc.test.ts` use hand-computed reference values
- Run single test file: `npx vitest run tests/unit/calc.test.ts`
- Current suite: 73 tests across 9 files (all pass)

---

## Common Gotchas

1. **API patch whitelists** — `src/app/api/business/route.ts` uses `splitPatch`; the whitelist key names must match the real Prisma fields (`defaultLabourMarkupBp`, `defaultMaterialMarkupBp`, `defaultLabourRatePence`) — stale/dead keys are silently dropped
2. **Null-clearing fields** — `sanitizeNumbers` in `src/server/businesses.ts` must pass `null` through (not coerce to 0) so clearing a rate/markup persists
3. **AI-generated content** always requires business owner review before sending (schema tracks `aiWarningsJson`)
4. **Line items** — unconfirmed (AI-suggested) items count as zero in totals until `isConfirmed=true`
5. **Labour calc** prefers `hours × rate` over `qty × unitCost` when both present
6. **Client list staleness** — `ClientList` refetches on `pageshow`/`focus`; keep that when editing the list

---

## Key Files to Know

| File | Purpose |
|------|---------|
| `prisma/schema.prisma` | Full data model + money conventions |
| `src/lib/env.ts` | Validated env access, `assertEnvOk()` |
| `src/lib/money.ts` | `parsePence`, `parsePercentToBp`, `penceToInputString`, formatters |
| `src/lib/validators.ts` | Zod schemas (`optionalUrl` accepts null, lenient `optionalPhone`) |
| `src/server/auth.ts` | Better Auth config |
| `src/server/db.ts` | Prisma singleton |
| `src/middleware.ts` | Route protection |
| `src/lib/calc/quote.ts` | Quotation calculation engine |
| `src/lib/calc/types.ts` | Calculation types (Config, LineItemInput) |
| `src/server/api-utils.ts` | Standard API response helpers |
| `src/components/ui/inputs.tsx` | `MoneyInput`, `PercentInput`, `Input`, `Select`, `Textarea` |
| `src/components/layout/AppShell.tsx` | Responsive shell (sidebar, mobile top bar, bottom nav) |

---

## Adding Features

1. **Database changes:** Edit `prisma/schema.prisma` → `npm run db:migrate`
2. **Server actions:** Add to `src/server/` (or route handlers in `src/app/api/`)
3. **Components:** Use `@/components/ui/` primitives (`Button`, `Field`, `inputs`, `display`)
4. **Calculations:** Extend `src/lib/calc/` — keep integer math, add tests
5. **Env vars:** Update `.env.example` and `src/lib/env.ts`
6. **Mobile:** verify at 375/390/768px (no horizontal overflow, 44px targets, safe areas intact)
