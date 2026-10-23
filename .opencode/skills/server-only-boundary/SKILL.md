---
name: server-only-boundary
description: Use when hardening the server/client boundary in a Next.js app — install server-only, prevent server code from leaking into browser bundles, scan production builds for secret leaks, and enforce boundaries with ESLint.
---

# Server-Only Boundary

## Overview

Every JavaScript file Next.js delivers to the browser is public. Anyone who opens
DevTools can read it. The `server-only` package turns a **convention** ("don't
import server code in client components") into a **build-time error** — if a
module that imports `server-only` is bundled for the client, the build fails.

Three enforcement layers, in order of rigidity:

| Layer | What it catches | Where it runs |
|-------|----------------|---------------|
| ESLint `no-restricted-imports` | Runtime `@/server/*` imports in `src/components/` | Lint / CI |
| `import "server-only"` | Any server module bundled into a client entry point | `next build` |
| Secret scan of `.next/static/` | Env var values that leaked into client JS | Manual / CI script |

## When to use

- Adding a new file to `src/server/` or any module that touches the database,
  API keys, or credentials.
- Moving server-only functions that were previously shared with client code.
- After a security review or before a production deploy.
- Onboarding a new contributor who may not know the boundary conventions.

## Rule 1: Mark every server file

Add `import "server-only";` as the **first import** in every file that touches
the database, environment variables, API keys, or credentials.

```ts
// src/server/invoices.ts
import "server-only";

import { db } from "@/server/db";
import { env } from "@/lib/env";
// ... rest of module
```

**What qualifies as server-only:**

- Any file importing `@/server/db` (Prisma singleton)
- Any file reading `env.*` (the validated env object from `src/lib/env.ts`)
- Any file using Node.js built-ins (`node:fs`, `node:path`, `node:crypto`, etc.)
- Any file importing from another `server-only` module

**Also mark `src/lib/` files with server dependencies:**

```ts
// src/lib/env.ts — reads process.env secrets, only imported by server code
import "server-only";

// src/lib/calc/quarterly.ts — imports @/server/db
import "server-only";
```

If a `src/lib/` file has zero server dependencies (pure math, pure string
functions, browser APIs), it stays unmarked and is safe for client imports.

## Rule 2: Never export server and client from the same file

If a module is imported by both server and client code, the server logic and
client-facing exports must live in **separate files**.

```txt
✗ WRONG — server function and client component in the same file
src/server/email-templates.ts   ← has fillTemplate() + shareText()
src/components/quote/EmailSendPanel.tsx  ← "use client", imports shareText()

✓ CORRECT — shared pure functions moved to src/lib/
src/lib/email-templates.ts      ← pure string functions, zero imports
src/server/email-senders.ts     ← imports from @/lib/email-templates
src/components/quote/EmailSendPanel.tsx  ← imports from @/lib/email-templates
```

**Decision rule:** If a file has `import "server-only"` and is also imported by
a `"use client"` component, the shared exports must move to `src/lib/`. The
server file keeps only server-only logic.

## Rule 3: ESLint guard on `src/components/`

Add this to `eslint.config.mjs` to catch runtime server imports in client
components at lint time:

```js
{
  files: ["src/components/**/*.{ts,tsx}"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [
          {
            name: "@/server",
            allowTypeImports: true,
            message:
              "Server modules must not be imported in client components. " +
              "Use `import type` for types only, or move shared logic to src/lib/.",
          },
        ],
        patterns: [
          {
            group: ["@/server/*"],
            allowTypeImports: true,
            message:
              "Server modules must not be imported in client components. " +
              "Use `import type` for types only, or move shared logic to src/lib/.",
          },
        ],
      },
    ],
  },
}
```

**`allowTypeImports: true`** lets `import type { ... }` through (TypeScript
erases these at compile time — zero runtime code). Only actual `import { ... }`
statements are flagged as errors.

**Why `src/app/` is excluded:** Server Component pages (e.g. `src/app/page.tsx`)
and API routes (`src/app/api/**/route.ts`) legitimately import from `@/server/`.
The ESLint rule targets only `src/components/`, where every file is a client
component or used by one.

## Rule 4: Scan production builds for leaked secrets

After `npm run build`, scan the **client-side output** for secret values:

```powershell
# From the .env file, extract the actual secret values (not var names)
$secrets = @(
    "your-actual-better-auth-secret",
    "your-actual-api-key",
    "your-actual-email-password"
)

# Scan only client bundles — NOT server chunks (those are Node.js-only)
$results = Get-ChildItem -Recurse -File -Path ".next\static" |
    Select-String -Pattern $secrets -SimpleMatch

if ($results) {
    Write-Host "LEAK FOUND:"
    $results | ForEach-Object { Write-Host "  $($_.Path):$($_.LineNumber)" }
} else {
    Write-Host "CLEAN: No secrets in client bundles"
}
```

**What's safe vs. what's a leak:**

| Finding | Safe? |
|---------|-------|
| Env var **names** (`BETTER_AUTH_SECRET`, `OPENAI_API_KEY`) as string literals in `better-auth` internals or UI labels | Yes — these are just property keys, not values |
| Actual secret **values** (`tFdKP833...`, `sk-proj-4kX...`) in `.next/static/` | **No — this is a leak** |
| Secret values in `.next/server/` | Expected — server chunks never reach the browser |

**Also scan for the env var names themselves** to catch cases where `process.env`
is referenced directly (which Next.js inlines at build time for `NEXT_PUBLIC_*`
vars):

```powershell
rg -i "BETTER_AUTH_SECRET|OPENAI_API_KEY|EMAIL_PASS|DATABASE_URL" .next\static\
```

## Common mistakes

### Importing runtime functions from `@/server/` in a client component

```tsx
// ✗ WRONG — bundles Prisma, env, Node.js into client
"use client";
import { sendInvoiceEmail } from "@/server/invoices";

// ✓ CORRECT — call the server function from an API route instead
"use client";
const res = await fetch("/api/invoices/123/email", { method: "POST" });
```

### Putting server-only code in `src/lib/` without the import

```ts
// ✗ WRONG — this file lives in src/lib/ but has server deps
import { db } from "@/server/db";
export async function getInvoices() { ... }

// ✓ CORRECT — add the import, or move to src/server/
import "server-only";
import { db } from "@/server/db";
export async function getInvoices() { ... }
```

### Forgetting to update import paths after moving a file

```ts
// ✗ WRONG — old path after moving email-templates.ts to src/lib/
import { shareText } from "@/server/email-templates";

// ✓ CORRECT
import { shareText } from "@/lib/email-templates";
```

### Using `import` instead of `import type` for server types in client components

```tsx
// ✗ ERROR — runtime import of server module (ESLint catches this)
import { InvoiceDto } from "@/server/invoices";

// ✓ CORRECT — type-only, erased at compile time, ESLint allows it
import type { InvoiceDto } from "@/server/invoices";
```

## Verification checklist

After making changes, run in order:

```bash
npm run lint        # ESLint — zero errors expected
npm run typecheck   # TypeScript compilation
npm run build       # server-only build-time guard — MUST pass
```

Then scan the build output for secret leaks (Rule 4).
