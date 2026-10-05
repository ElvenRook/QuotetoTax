# HMRC / GOV.UK update watcher

Monthly watcher that detects changes to official GOV.UK tax pages and opens a
GitHub **issue** for a human to review. Nothing is auto-installed and no
auto-PR is opened — that is deliberate (issue-only at start; can change later).

- Workflow: `.github/workflows/hmrc-watch.yml` — `schedule: 30 6 3 * *`
  (06:30 UTC on the 3rd of each month) + manual `workflow_dispatch`.
- Script: `scripts/hmrc-watch/check.mjs` — plain Node (20+), **zero
  dependencies** (`fetch` + `node:crypto` only).

## What it watches

Manifest: [`sources.json`](./sources.json).

- **Content pages** (7): VAT rates, Income Tax rates, NI rates, Self
  Assessment deadlines, employee tax relief, simplified expenses, AMAP
  mileage rates — each entry carries **mapping hints** to the app files and
  tests that lock the corresponding constants.
- **HMRC announcements**: latest 15 results from the GOV.UK search API
  (`filter_organisations=hm-revenue-customs`, `order=-public_timestamp`),
  deduped by link.
- **Synthetic warning**: if the current 6-Apr-based tax year key is missing
  from `TAX_RATES` in `src/server/self-assessment.ts` (silent-fallback risk
  in `getTaxRates()`), the run reports it even when no page changed.

**Diff method = sha256 of page content**, never `updated_at` — GOV.UK bumped
timestamps on nearly every tax page in Sep–Oct 2026 with no content change.
`answer` pages hash `details.body`; `guide` pages hash `details.parts`
(slug/title/body). `known404` in the manifest lists paths that must never be
watched. **MTD API changelogs are out of scope** (the app has no direct HMRC
API client — Xero/QuickBooks own MTD filing).

## Usage

```bash
node scripts/hmrc-watch/check.mjs            # --check (default): diff vs snapshot, print digest, write nothing
node scripts/hmrc-watch/check.mjs --write    # refresh snapshot.json + write updates/YYYY-MM.md
node scripts/hmrc-watch/check.mjs --check --digest-out=path.md   # also write digest to a file
```

Exit codes: `0` unchanged (or `--write` completed), `1` transient fetch error
(retry; no issue), `2` source failure — a watched page returned 404/has no
usable content, or the baseline snapshot is missing (issue-ready text on
stdout). When `$GITHUB_OUTPUT` is set the script also writes
`status=<unchanged|changed|source_failed|no_baseline|fetch_error>`.

## Monthly flow

1. Workflow runs on the 3rd. If anything changed it **creates or updates the
   single open `hmrc-watch`-labelled issue** with the digest
   (`updates/YYYY-MM.md` content); unchanged = no-op.
2. A human reviews the linked pages against the mapping hints and edits code
   + tests manually. **No automatic modification of tax constants.**
3. Refresh the baseline: `node scripts/hmrc-watch/check.mjs --write`, then
   commit `docs/hmrc-watch/**` (snapshot + digest) with the change.
4. Close the issue.

Until step 3 lands, the next run re-detects the same change and updates the
same issue — the snapshot never advances on its own (the workflow has
`contents: read` only).

## Tests

`tests/unit/hmrc-watch.test.ts` covers the pure logic: hashing, content
payload extraction, tax-year key math, `TAX_RATES` parsing, snapshot diffing,
and digest/issue rendering. Run with `npx vitest run tests/unit/hmrc-watch.test.ts`.

## Adding a source

1. Verify `https://www.gov.uk/api/content<path>` returns 200 **and** has
   `details.body` or `details.parts`.
2. Add an entry to `sources.json` with `id`, `path`, `label` and `affected`
   mapping hints (app files + tests).
3. `node scripts/hmrc-watch/check.mjs --write` to fold it into the snapshot,
   commit together.

Deliberately out of scope: in-app cron/pg-boss job, AI extraction (later
phase; needs Actions secrets), PAT/auto-PR, MTD API changelogs.
