# Quotation Master

Create accurate, professional UK quotations for local service businesses.

## Features

- **5-step quotation wizard** — Details → Line items → Markups & pricing → AI assistant → Review & finalise
- **Mandatory details enforcement (new quotes)** — newly created quotes can't move past Details until job info is complete; existing quotes opened from the list can be reviewed and revised freely
- **Line items** — materials, labour (hours × rate) and other costs, with per-line markup
- **AI assistant** — draft descriptions, line items, risks, phases and trade spec sheets; every AI-suggested item requires review + confirmation before it counts in totals
- **Trade spec sheets** — pick a trade (roofing, electrical, cleaning, …) and AI drafts the measurements that matter for the job (roof area, circuits, rooms); fields are editable and stay as job notes — they never change the totals
- **Line item attributes** — trade-specific label/value detail (e.g. "Circuits: 3") shown under items on the PDF
- **Markups & pricing** — labour/material markups, payment terms, automatic recalculation
- **Client management** — search, add and manage clients; link straight into a new quotation
- **Branding** — upload your company logo in Settings; it appears on the branded quotation PDF
- **PDF export & email** — branded quotation PDF (via `@react-pdf/renderer`) and Gmail SMTP sending
- **Invoices** — create invoices from accepted quotations, VAT + CIS handling, statutory late-payment interest, payment tracking (partials, methods), revision history
- **Credit notes** — issue credit notes against invoices, allocate to specific payments, email to clients, share via secure links
- **Job costing** — track costs per job (materials, labour, subcontractors, other), cost breakdown donut chart, cost distribution stack, revenue vs cost comparison
- **Assets register** — manage business assets (tools, vehicles, equipment), track purchase cost, depreciation (straight-line), disposal, link assets to jobs
- **Dashboard** — active/total/accepted value, "Money in" card (quarterly takings, top payers, payment methods), outstanding/overdue receivables
- **Business calendar** — scheduled jobs from quotation start/completion dates plus your own events, in a month-grid view
- **Re-quote from rejected** — create a new DRAFT from a rejected quotation with linked audit trail and revision numbering
- **Revisions & status lifecycle** — Draft → Sent → Accepted / Rejected / Expired → Archived; sent quotations auto-expire after their validity window (default 30 days)
- **AI assistant (review-gated)** — draft descriptions, line items, risks, phases and trade spec sheets; every AI-suggested item requires review + confirmation before it counts in totals or can be sent
- **Security hardening** — optional Turnstile bot challenge on auth forms, Google sign-in, behavioural rate limiting/banning, per-request CSP with nonces, tenant-isolated data access
- **Mobile-optimised** — responsive app shell with bottom tab bar, iOS safe-area support, 44px touch targets

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript (strict)
- **Auth:** Better Auth with Prisma adapter (`qm` cookie prefix, 30-day sessions, 2FA, optional Turnstile + Google sign-in)
- **Database:** Prisma + SQLite (dev), PostgreSQL ready via `DATABASE_URL`
- **Styling:** Tailwind CSS v4, `@tailwindcss/postcss`
- **PDF:** `@react-pdf/renderer`
- **Testing:** Vitest
- **Error tracking:** optional Sentry/GlitchTip via `SENTRY_DSN`

## Getting Started

### Prerequisites

- Node.js 20+ (built with 24)

### Install

```bash
npm install
```

### Environment

Copy `.env.example` to `.env` and fill in the required values:

```bash
cp .env.example .env
```

- **Required:** `BETTER_AUTH_SECRET` — generate with:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
  ```
- **Optional:** `DATABASE_URL`, `APP_URL`, AI provider keys (Groq), Gmail SMTP credentials, `WEBHOOK_SECRET`

### Database

```bash
npm run db:migrate   # apply schema migrations
npm run db:seed      # seed demo data + default business
```

The seed creates a demo account: `owner@example.com` / `Passw0rd!2026`

### Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

> **Note:** if you've just made changes and the dev server has been running for a long time, restart it before building — see `AGENTS.md` for the build gotcha.

## Scripts

| Task | Command |
|------|---------|
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Start (production) | `npm run start` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Test (once) | `npm run test` |
| Test (watch) | `npm run test:watch` |
| Dependency audit | `npm run audit` |
| DB migrate | `npm run db:migrate` |
| DB push | `npm run db:push` |
| DB seed | `npm run db:seed` |
| DB backup | `npm run db:backup` |
| E2E tests | `npm run test:e2e` |
| E2E tests (UI mode) | `npm run test:e2e:ui` |

## E2E / cross-browser tests

Playwright drives the app across Chrome, Firefox, Safari, Android Chrome
(Pixel 7, Galaxy S8) and iOS Safari (iPhone 15) — **192 tests** across 9
spec files covering auth, the app shell, bank details, client CRUD, CSV import,
phone/WhatsApp flow, invoice sharing, tax quarters, expenses, and the full
quote → accepted → invoice → paid-in-full journey. See
`docs/playbook/cross-browser.md` for the matrix, known engine quirks and how
to add tests.

- Runs on **port 3100** against a throwaway `prisma/e2e.db` (never the dev DB).
- `npm run test:e2e` re-seeds the e2e database, then runs the suite.
- Requires `@playwright/test` browsers: `npx playwright install chromium firefox webkit`.
- Do **not** run the e2e suite while `npm run dev` is active on port 3000's
  `.next-dev`… actually you can: the e2e dev server builds into `.next-e2e`
  (`NEXT_E2E_DIST=1`) so it never conflicts with the main dev server (which
  uses `.next-dev`, separate from the production build's `.next`).

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, the full test
suite, `npm audit` and the cross-browser Playwright suite on every push to
`main` and pull request.

## Deployment

The app is a standard Next.js 16 build — `npm run build` then `npm run start`
behind a reverse proxy, or deploy to any Next.js-compatible host (e.g. Vercel).
For production, set `DATABASE_URL` to PostgreSQL, `APP_URL` to the public URL,
and a production `BETTER_AUTH_SECRET`. A liveness/readiness probe is exposed
unauthenticated at `/api/health` (200 with `{"status":"ok","db":"up"}`, 503 if
the database is unreachable).

**Resource limits:** cap Node's heap (`NODE_OPTIONS=--max-old-space-size=512`)
in the process manager and set host-level memory/CPU limits (systemd
`MemoryMax`, container `--memory`/`--cpus`) — the app is a single small
instance and should never be allowed to exhaust the host.

**CORS policy:** the app deliberately sets no CORS headers — the UI and API
share one origin, and browsers block cross-origin reads by default, so nothing
is exposed to third-party sites and no wildcard is ever configured. Do not add
a permissive `Access-Control-Allow-Origin` in front of it.

## Backups

- **SQLite (dev):** `npm run db:backup` snapshots `prisma/dev.db` (plus WAL/SHM)
  into `backups/` and keeps the 14 most recent. Schedule it however you like
  (Task Scheduler, cron).
- **PostgreSQL (prod):** use `pg_dump` — e.g.
  `pg_dump "$DATABASE_URL" -Fc -f backup-$(date +%F).dump`, keep snapshots
  off-host (S3, Backblaze, etc.). Test a restore at least once.

## Project Structure

```
src/
├── app/             # App Router routes + API route handlers
│   ├── (app)/       #   protected pages (dashboard, quotations, clients, calendar, settings, assets)
│   ├── (auth)/      #   sign in / sign up
│   └── api/         #   REST API (quotations, clients, business, ai, email, pdf, calendar, assets)
├── components/
│   ├── ui/          # primitives: Button, inputs (MoneyInput, PercentInput), display
│   ├── layout/      # AppShell (sidebar, mobile top bar, bottom tab nav)
│   ├── quote/       # wizard, line items, costing, AI panel, spec-sheet editor, status actions
│   ├── clients/     # list + form
│   ├── calendar/    # month grid, day panel, event form
│   ├── dashboard/   # metric cards, status pills, recent quotations
│   ├── invoices/    # editor, list, payments panel
│   ├── credit-notes/ # editor, list, email panel
│   ├── jobs/        # job detail, cost entry, cost breakdown charts
│   ├── assets/      # asset register, detail, form
│   ├── mileage/     # mileage tracking
│   ├── bank/        # bank import reconciliation
│   ├── vat/         # VAT computation
│   └── settings/    # business profile, defaults, terms, bank details
├── lib/             # shared utilities (calc engine, money, validators, spec, env, format, depreciation)
└── server/          # server-only (db, auth, business logic, api-utils, assets, email)
```

## Money Conventions

All monetary values are stored as **integer pence** (`BigInt` in DB, `bigint` in TS).
Percentages are stored as **basis points** (1% = 100bp, `Int`). **Never use floats for money.**
Forms use the buffered `MoneyInput` / `PercentInput` components which parse loose UK input on blur.

## Learn More

- [Next.js Documentation](https://nextjs.org/docs) — learn about Next.js features and API
- [Tailwind CSS](https://tailwindcss.com/docs) — styling
- [Better Auth](https://www.better-auth.com/) — authentication
- [Prisma](https://www.prisma.io/docs) — database access
