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

- **Framework:** Next.js 15 (App Router), React 19, TypeScript strict
- **Auth:** Better Auth with Prisma adapter, cookie prefix `qm`, 30-day sessions
- **Database:** Prisma + SQLite (dev), PostgreSQL ready via `DATABASE_URL`
- **Styling:** Tailwind CSS v4, `@tailwindcss/postcss`
- **Testing:** Vitest (node env), tests in `tests/unit/**/*.test.{ts,tsx}`
- **Path alias:** `@/*` → `./src/*`

---

## Critical Conventions

**Money handling** (enforced in Prisma schema & calc engine):
- All monetary values = **integer pence** (`BigInt` in DB, `bigint` in TS)
- Percentages = **basis points** (1% = 100bp, stored as `Int`)
- **Never use floats** for money anywhere

**Auth & middleware:**
- Protected routes: `/dashboard`, `/quotations`, `/clients`, `/settings`, `/onboarding`
- Auth routes redirect to `/dashboard` if already signed in
- Middleware reads `qm` session cookie via `better-auth/cookies`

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

## Testing Notes

- `vitest.config.ts`: node env, `@` alias, setup file imports `@testing-library/jest-dom/vitest`
- Test timeout: 30s, hook timeout: 60s
- Calculation tests in `tests/unit/calc.test.ts` use hand-computed reference values
- Run single test file: `npx vitest run tests/unit/calc.test.ts`

---

## Common Gotchas

1. **Prisma client singleton** in `src/server/db.ts` — reuse across hot reloads
2. **Better Auth tables** must keep exact names/shapes for Prisma adapter (see schema comments)
3. **Quote numbering** uses `Business.quoteSeq` + `BusinessSettings.quoteNumberFormat` (default `QT-{SEQ:5}-{YYYY}`)
4. **AI-generated content** always requires business owner review before sending (schema tracks `aiWarningsJson`)
5. **Line items** — unconfirmed (AI-suggested) items count as zero in totals until `isConfirmed=true`
6. **Labour calc** prefers `hours × rate` over `qty × unitCost` when both present

---

## Key Files to Know

| File | Purpose |
|------|---------|
| `prisma/schema.prisma` | Full data model + money conventions |
| `src/lib/env.ts` | Validated env access, `assertEnvOk()` |
| `src/server/auth.ts` | Better Auth config |
| `src/server/db.ts` | Prisma singleton |
| `src/middleware.ts` | Route protection |
| `src/lib/calc/quote.ts` | Quotation calculation engine |
| `src/lib/calc/types.ts` | Calculation types (Config, LineItemInput) |
| `src/server/api-utils.ts` | Standard API response helpers |

---

## Adding Features

1. **Database changes:** Edit `prisma/schema.prisma` → `npm run db:migrate`
2. **Server actions:** Add to `src/server/` (or route handlers in `src/app/api/`)
3. **Components:** Use `@/components/ui/` primitives (`Button`, `Field`, `inputs`, `display`)
4. **Calculations:** Extend `src/lib/calc/` — keep integer math, add tests
5. **Env vars:** Update `.env.example` and `src/lib/env.ts`