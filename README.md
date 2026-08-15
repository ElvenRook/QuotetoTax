# Quotation Master

Create accurate, professional UK quotations for local service businesses in under a minute.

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
- **Business calendar** — scheduled jobs from quotation start/completion dates plus your own events, in a month-grid view
- **Revisions & status lifecycle** — Draft → Sent → Accepted / Rejected / Expired → Archived; sent quotations auto-expire after their validity window (default 30 days)
- **Dashboard** — active/total/accepted value, status counts (including expired) and recent quotations
- **Mobile-optimised** — responsive app shell with bottom tab bar, iOS safe-area support, 44px touch targets

## Tech Stack

- **Framework:** Next.js 15 (App Router, Turbopack), React 19, TypeScript (strict)
- **Auth:** Better Auth with Prisma adapter (`qm` cookie prefix, 30-day sessions)
- **Database:** Prisma + SQLite (dev), PostgreSQL ready via `DATABASE_URL`
- **Styling:** Tailwind CSS v4, `@tailwindcss/postcss`
- **PDF:** `@react-pdf/renderer`
- **Testing:** Vitest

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

The seed creates a demo account: `owner@example.com` / `Passw0rd!x`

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
| DB migrate | `npm run db:migrate` |
| DB push | `npm run db:push` |
| DB seed | `npm run db:seed` |

## Project Structure

```
src/
├── app/             # App Router routes + API route handlers
│   ├── (app)/       #   protected pages (dashboard, quotations, clients, calendar, settings)
│   ├── (auth)/      #   sign in / sign up
│   └── api/         #   REST API (quotations, clients, business, ai, email, pdf, calendar)
├── components/
│   ├── ui/          # primitives: Button, inputs (MoneyInput, PercentInput), display
│   ├── layout/      # AppShell (sidebar, mobile top bar, bottom tab nav)
│   ├── quote/       # wizard, line items, costing, AI panel, spec-sheet editor, status actions
│   ├── clients/     # list + form
│   ├── calendar/    # month grid, day panel, event form
│   ├── dashboard/   # metric cards, status pills, recent quotations
│   └── settings/    # business profile, defaults, terms, bank details
├── lib/             # shared utilities (calc engine, money, validators, spec, env, format)
└── server/          # server-only (db, auth, business logic, api-utils)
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
