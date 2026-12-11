https://github.com/user-attachments/assets/0a7fe301-d6bd-49ec-aa1b-8b75d4160940
# QuotetoTax

**The open-source quoting and invoicing platform built for UK trades and service businesses.**

Stop wrestling with spreadsheets, chasing late payments, and guessing at job costs. QuotetoTax gives you a single place to create professional quotes, convert them to invoices, track payments, and manage clients - all from your phone or laptop.

---

## Download and install (Windows / macOS)

Free desktop installers are published on the [Releases page](https://github.com/ElvenRook/QuotetoTax/releases/latest):

| Platform | Download | Notes |
|----------|----------|-------|
| Windows 10/11 x64 | `QuotetoTax-Setup-<version>-x64.exe` | Per-user install, no admin rights |
| macOS 13+ (Apple Silicon / Intel) | `QuotetoTax-<version>-arm64.dmg` / `-x64.dmg` | Drag to Applications |
| Portable (either OS) | `...-portable.zip` / `.tar.gz` | Unzip and run, no installer |

The first run opens a local setup page: it downloads a private PostgreSQL 17 once, creates the database, and asks for an optional AI provider key (OpenAI, Anthropic or OpenRouter). No cloud account or external service is needed - the app runs at `http://localhost:3000`, and the first account you create on the sign-up page is ready immediately (no email or SMTP setup).

The installers are currently **unsigned**: Windows SmartScreen may ask you to confirm ("More info → Run anyway") and macOS may require right-click → Open the first time. Every release publishes `SHA256SUMS.txt` so you can verify the download. See [docs/installer.md](docs/installer.md) for the full guide (data locations, backups, troubleshooting and how releases are built).

---

## Why QuotetoTax?

- **Built for the UK** — VAT, CIS, statutory late-payment interest, and GB phone formatting baked in. No bolt-ons, no plugins, no workarounds.
- **Quote to cash in minutes** — a guided 5-step wizard takes you from job details to a branded PDF quote. Accept it, and it becomes a job you can invoice straight from — costs and revenue stay linked.
- **AI that helps, not hallucinates** — draft descriptions, line items, risk assessments, and trade-specific spec sheets with AI. Every suggestion is review-gated: you confirm before it touches a total or gets sent to a client.
- **Works on the job site** — responsive design with 44px touch targets, iOS safe-area support, and a bottom tab bar. Works great on a phone in your pocket or a tablet on a workbench.
- **Self-hosted and private** — your data stays on your machine or your server. No SaaS vendor has access to your clients, quotes, or finances.

---

## Features at a Glance

| Category | What you get |
|----------|--------------|
| **Quoting** | 5-step wizard, line items (materials, labour, other), per-line markups, labour hours × rate, AI assistant for descriptions & spec sheets, branded PDF export, email sending |
| **Invoicing** | Convert accepted quotes to jobs, then invoice from the job (one-click), VAT & CIS reverse-charge, statutory late-interest calculation, partial payments, revision history, credit notes |
| **Clients** | Search, add, manage, link straight into a new quote; CSV/paste import with column mapping; client self-service portal |
| **Job Costing** | Track materials, labour, subcontractors, and other costs per job; cost breakdown charts; revenue vs cost comparison |
| **Dashboard** | Active/total/accepted quote value, quarterly takings, top payers, payment methods, outstanding & overdue receivables |
| **Calendar** | Month-grid view with scheduled jobs from quote dates plus your own events |
| **Assets** | Register tools, vehicles, and equipment; track purchase cost, straight-line depreciation, and disposal |
| **Recurring** | Set up recurring invoice templates that auto-generate invoices on a schedule |
| **Security** | Turnstile bot challenge, Google sign-in, mandatory TOTP MFA + passkeys, behavioural rate limiting, per-request CSP with nonces, tenant-isolated data |

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16 (App Router, Turbopack) |
| UI | React 19, Tailwind CSS v4, lucide-react icons |
| Auth | Better Auth with Prisma adapter - 2h idle / 12h absolute session timeouts, session cookies, mandatory TOTP MFA + passkeys, Google OAuth, optional Turnstile |
| Database | Prisma + PostgreSQL 17 (local — `localhost:5432/qtt_dev`, see `.env`) |
| PDF | `@react-pdf/renderer` — branded quotation & invoice PDFs |
| Email | nodemailer (SMTP) or Resend HTTP API via `EMAIL_PROVIDER` |
| Payments | Stripe Connect integration |
| AI | Any OpenAI-compatible API — Groq, OpenAI, or offline fallback |
| Testing | Vitest (unit + integration) + Playwright (cross-browser E2E) |
| Error tracking | Optional Sentry/GlitchTip via `SENTRY_DSN` |

---

## Quick Start

### 1. Install

```bash
git clone https://github.com/ElvenRook/quotation-master.git
cd quotation-master
npm install
```

### 2. Configure

```bash
cp .env.example .env
```

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Paste it into `BETTER_AUTH_SECRET` in `.env`. That's the only required value to get running — everything else is optional.

### 3. Set up the database

```bash
npm run db:migrate
npm run db:seed
```

The seed creates a demo account you can log in with immediately.

### 4. Run

```bash
npm run dev
```

Open **http://localhost:3000** and sign in with `owner@example.com` / `Passw0rd!2026`.

---

## Deploying to Production

QuotetoTax is a standard Next.js app — `npm run build` then `npm run start` behind a reverse proxy. For production:

- Set `DATABASE_URL` to a PostgreSQL connection string
- Set `APP_URL` to your public URL
- Set a strong, unique `BETTER_AUTH_SECRET`
- Configure email (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`) for password reset and quote sending

A health probe is available at `/api/health` (unauthenticated, returns 200 with `{"status":"ok","db":"up"}` or 503 when the database is unreachable).

---

## Scripts

| Task | Command |
|------|---------|
| Dev server | `npm run dev` |
| Build | `npm run build` |
| Start (production) | `npm run start` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Unit tests | `npm run test` |
| E2E tests | `npm run test:e2e` |
| DB migrate | `npm run db:migrate` |
| DB seed | `npm run db:seed` |
| DB backup | `npm run db:backup` |
| File backup | `npm run files:backup` |
| Security audit | `npm run security:full` |

---

## Project Structure

```
src/
├── app/              # App Router routes + API route handlers
│   ├── (app)/        #   protected pages (dashboard, quotations, invoices, clients, calendar, settings)
│   ├── (auth)/       #   sign in / sign up / reset password
│   └── api/          #   REST API (quotations, clients, invoices, AI, email, PDF, calendar, assets)
├── components/
│   ├── ui/           # primitives: Button, inputs (MoneyInput, PercentInput), display components
│   ├── layout/       # AppShell (sidebar, mobile top bar, bottom tab nav)
│   ├── quote/        # wizard, line items, costing, AI panel, spec-sheet editor
│   ├── clients/      # list + form + CSV import
│   ├── calendar/     # month grid, day panel, event form
│   ├── dashboard/    # metric cards, status pills, recent quotations
│   ├── invoices/     # editor, list, payments panel
│   ├── credit-notes/ # editor, list, email panel
│   ├── jobs/         # job detail, cost entry, cost breakdown charts
│   └── settings/     # business profile, defaults, terms, bank details
├── lib/              # shared utilities (calc engine, money, validators, spec, env, format)
└── server/           # server-only (db, auth, business logic, API helpers, email, AI)
```

---

## Testing

```bash
npm run test          # 2123 unit & integration tests
npm run test:e2e      # cross-browser E2E (Chrome, Firefox, Safari, Android, iOS)
```

E2E tests run against a throwaway database on port 3100 — they never touch your dev database.

---

## Contributing

1. Fork the repo
2. Create a feature branch
3. Make your changes
4. Run `npm run lint && npm run typecheck && npm run test` to verify
5. Open a pull request

---

## License

MIT
