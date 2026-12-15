# Desktop installer (Windows / macOS)

QuotetoTax ships as a local server plus a desktop launcher: the installer puts
the app and a pinned Node.js runtime on disk, and the first run downloads
PostgreSQL 17, initialises a private database in your user folder, applies the
schema and opens the app in your browser. Nothing else needs to be installed
first.

Artifacts are built by `.github/workflows/release.yml` on every `v*` tag and
attached to the GitHub Release with `SHA256SUMS.txt`.

| Platform | Artifact |
| --- | --- |
| Windows 10/11 x64 | `QuotetoTax-Setup-<version>-x64.exe` (Inno Setup) |
| Windows portable | `QuotetoTax-<version>-win-x64-portable.zip` |
| macOS 13+ Apple Silicon | `QuotetoTax-<version>-arm64.dmg` |
| macOS 13+ Intel | `QuotetoTax-<version>-x64.dmg` |
| macOS portable | `QuotetoTax-<version>-darwin-<arch>-portable.tar.gz` |

---

## Using it

1. **Install** the app (Windows: run the setup `.exe`; macOS: open the `.dmg`
   and drag QuotetoTax to Applications).
2. **Open QuotetoTax** from the Start menu / Applications. The first run opens
   `http://127.0.0.1:3333`:
   - **Database** - recommended: *Install a private PostgreSQL 17*. It downloads
     the pinned EDB archive once (~316 MB), verifies its SHA256, initialises a
     cluster on `127.0.0.1` (port 55432 by default), and creates the database.
     Advanced users can paste an existing `postgresql://` URL instead.
   - **App port** - 3000 by default; the setup page picks another free port if
     it is taken.
   - **AI (optional)** - `None (offline)`, `OpenAI`, `Anthropic` or `OpenRouter`,
     plus an API key and model. `Test connection` performs one tiny request.
     Without a key the app uses its built-in offline generator.
3. **Use it** - the browser opens at `http://localhost:<port>`. Create the
   first account on the normal sign-up page. A desktop install has no mail
   server, so the account is created already verified and signed in - no
   verification email or SMTP settings are needed. MFA enrolment (authenticator
   app or passkey) follows immediately.

The launcher keeps running the app in the background. Use the **Stop
QuotetoTax** shortcut to stop both the app and the managed database.

### Where your data lives

| | Windows | macOS |
| --- | --- | --- |
| Install | `%LOCALAPPDATA%\Programs\QuotetoTax` | `QuotetoTax.app` in Applications |
| Config + database + attachments | `%LOCALAPPDATA%\QuotetoTax` | `~/Library/Application Support/QuotetoTax` |
| Logs | `<data>\logs` | `~/Library/Application Support/QuotetoTax/logs` |

`QTT_DATA_DIR` overrides the data location (useful for portable installs or
putting the database on another drive). The config file is `config.env` inside
the data directory and contains `BETTER_AUTH_SECRET`, the database password and
any AI key - treat it as a secret. The downloaded PostgreSQL binaries live in
`<data>/runtime/postgresql`, so the install folder can be replaced by an
upgrade without touching the database.

**Backups:** copy the data directory or, from a checkout, run `npm run db:backup`
against the managed database. Uninstalling QuotetoTax removes the program files
and stops the app; it asks before deleting the data directory (default: keep).

### Accounts and email

A desktop install runs entirely on your machine. The installer writes
`QTT_INSTALLER=1`, and the app treats that as a local deployment: accounts
created on the sign-up page are marked verified immediately and signed in (the
mandatory MFA enrolment still applies), and sign-up is always available because
there is no inbox to verify against.

Document email (quotations, invoices, reminders) is configured in the app at
**Settings → Email**: choose Gmail, Outlook or Custom, enter the business email
address and password (an app password for Gmail), and save. It works
immediately - there is nothing to add to `config.env` and no restart. A LAN mail
relay is allowed on a desktop install; standard ports only (25, 143, 465, 587,
993, 2525).

This is different from a hosted deployment, which must have SMTP (`EMAIL_*`) or
`RESEND_API_KEY` + `EMAIL_FROM` configured before sign-up is offered -
`requireEmailVerification` stays on there. The instance-level `EMAIL_*` values
remain the fallback for business email and are still what account mail (password
reset, email verification) uses.

There is no mail server to send a reset link from, so a forgotten password is
recovered locally from the launcher (see Troubleshooting); the Forgot password
page shows the exact command.

### Upgrading

Install the newer version over the old one. Your data directory, database,
attachments and `config.env` are never touched — the installer only replaces
the program files under `%LOCALAPPDATA%\Programs\QuotetoTax`
(`~/Applications/QuotetoTax.app` on macOS). Migrations are applied
automatically on the next start. PostgreSQL minor versions are updated by
replacing the binaries; the pinned major (17) stays fixed for the life of this
app major.

From **0.1.3** an upgrade also restarts the app by itself: the running server
reports a build id on `/api/health`, and the launcher compares it with the
bundle on disk, stopping the previous process and starting the new one when
they differ. Before 0.1.3 an upgrade could leave the old server running (it
keeps serving the build it loaded at boot), which showed as stale UI — notably
the "email verification is not configured" banner after upgrading from 0.1.1.

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| Setup page does not open | Run `Start QuotetoTax.cmd` in the install folder (Windows) or `runtime/node/bin/node launcher/main.mjs` (macOS) and read the console. |
| "Port already in use" | Re-run setup with a different app port, or stop whatever owns the port. |
| Database will not start | Check `<data>\logs\postgres.log`; the port may be taken or the data directory was moved. |
| App page is blank / 500 | Check `<data>\logs\app.log`; the launcher restarts migrations on every start. |
| After upgrading, the app still shows the old version (e.g. sign-up blocked by "email verification is not configured") | The previous server was still running. Stop QuotetoTax (Start menu → **Stop QuotetoTax**) and open it again. Fixed automatically from 0.1.3. |
| Virus warning on download | Builds are unsigned today; verify `SHA256SUMS.txt` and use "Run anyway" / right-click → Open. |
| Forgot the password | No email is sent by a desktop install. Recover locally with the launcher: `runtime\node\node.exe launcher\main.mjs reset-password --email you@example.com` (Windows) or `./runtime/node/bin/node launcher/main.mjs reset-password --email you@example.com` (macOS). It prompts for the new password (12+ characters) and signs out existing sessions. Add `--reset-mfa` if the authenticator app is lost too, then re-enrol at the next sign-in. |

Diagnostics:

```
runtime\node\node.exe launcher\main.mjs status   # JSON: app health + database state
runtime\node\node.exe launcher\main.mjs stop     # stop app + managed PostgreSQL
runtime\node\node.exe launcher\main.mjs reset-password --email you@example.com
```

---

## How the bundle is built

```
npm run build                 # Next standalone + postbuild prune (scripts/prune-standalone.mjs)
node installer/stage.mjs --target win-x64
node installer/smoke.mjs --target win-x64
```

`installer/stage.mjs` produces `installer/build/<target>/bundle`:

```
app/                        # .next/standalone + .next/static + public + docs guide
  installer-migrate.mjs     # pg-based Prisma-compatible migration runner
prisma/                     # schema + migrations (SQL)
launcher/                   # this installer's Node scripts (no dependencies)
runtime/node/               # pinned Node.js LTS (manifest)
runtime-manifest.json       # pinned Node/PostgreSQL URLs + SHA256
VERSION
```

PostgreSQL is **not** bundled in the installer; the setup page downloads it
from the pinned URL in `installer/runtime-manifest.json` and verifies the hash
before extracting. The same manifest pins the Node runtime that is bundled.

**Migrations without the Prisma CLI:** the bundle ships the app's existing `pg`
client and `installer/app-migrate.mjs`, which applies `prisma/migrations/*/migration.sql`
in order and maintains Prisma's `_prisma_migrations` ledger (same table shape,
same checksums). This keeps the bundle ~100 MB smaller than shipping the Prisma
CLI and stays compatible with `npm run db:migrate` in a checkout.

### Packaging

- **Windows:** `installer/windows/QuotetoTax.iss` (Inno Setup 6). Per-user
  install (`PrivilegesRequired=lowest`), shortcuts launch the app through
  `wscript` so no console window appears, and the uninstaller offers to delete
  the data directory (default No).
- **macOS:** `installer/macos/make-dmg.sh` wraps the bundle in `QuotetoTax.app`
  (LSUIElement, so it opens the browser without a dock icon) and builds a
  compressed DMG with an Applications shortcut. The EDB macOS PostgreSQL
  archive is x86_64: on Apple Silicon it runs under Rosetta 2 (installed on
  first use by macOS).

### Release workflow

`.github/workflows/release.yml` runs on `v*` tags (and manual dispatch):

1. `npm ci`, `prisma generate`, `npm run build` (build-time dummy env only).
2. Stage the bundle for `win-x64` and both macOS architectures; the pinned
   runtime archives are cached by manifest hash.
3. Smoke test: a real managed install in a temp data dir (download PostgreSQL,
   initdb, migrations, boot, `/api/health`, sign-in page), then stop and delete.
4. Package the `.exe`, DMGs and portable archives, generate `SHA256SUMS.txt`,
   and publish the GitHub Release.

The job publishes with the repository's own `GITHUB_TOKEN` (see
`permissions: contents: write`), so no personal access token or extra secret is
needed. Users download from
`https://github.com/ElvenRook/QuotetoTax/releases/latest`.

If no run starts after a tag push, check that push-triggered workflows are
firing at all (push to `main` and look for the CI run). After a deleted
repository is restored, GitHub can leave the push → Actions hook unarmed:
`workflow_dispatch` still works, and toggling Settings → Actions → General →
"Allow all actions and reusable workflows" off and on re-arms it. Recovering a
deleted repository also drops its Actions **secrets** — re-add them afterwards.

Optional signing secrets (the workflow builds unsigned artifacts without them):

| Secret | Purpose |
| --- | --- |
| `MACOS_SIGN_IDENTITY` | Developer ID Application identity for `codesign` |
| `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD` | `notarytool` submission + stapling |
| `WINDOWS_CERT_PFX`, `WINDOWS_CERT_PASSWORD` | Not wired yet - Authenticode signing needs `signtool` on the runner |

### GitHub Actions secrets

CI needs **no** secrets: `ci.yml` starts its own PostgreSQL service and uses
literal throwaway values. Only these are read by workflows, and all are
optional:

| Secret | Read by |
| --- | --- |
| `STRIX_LLM`, `LLM_API_KEY` | `strix.yml` (AI pentest, currently paused) |
| `MACOS_SIGN_IDENTITY`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD` | `release.yml` macOS signing/notarisation |

Set them from a dotenv file rather than typing each one:

```bash
# .github-secrets.env  (git-ignored; never commit it)
STRIX_LLM=openai/beam:cloud
LLM_API_KEY=...
```

```bash
gh secret set -f .github-secrets.env          # all keys in the file, repo-level
gh secret set STRIX_LLM --body "openai/beam:cloud"   # or one at a time
gh secret list                                # verify (values are hidden)
```

`gh secret set -f` uploads **every** key in the file, so point it at a file that
contains only what a workflow consumes — do not feed it the app's `.env`:
`DATABASE_URL`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY` and friends are runtime
configuration (read by the server at boot), not CI secrets. Nothing in
`.github/workflows/` references them, and putting them in Actions only widens
their exposure. For local development they belong in `.env.local`; on an
installed machine the setup page writes them to `config.env` in the data dir.

Secret scanning and push protection are enabled on the repository, so a commit
that adds a provider key is rejected before it reaches the remote, and a leaked
one raises an alert under Security → Secret scanning.

### Updating pinned runtimes

Edit `installer/runtime-manifest.json` (URL, SHA256, version, `rootDir`) and
run the workflow. Keep the PostgreSQL major at 17 for the current app major;
moving to a new major needs a dump/restore migration path, not an in-place
upgrade.

### Local notes

- The launcher binds the app and setup page to loopback only. LAN access is a
  deliberate manual change (`HOSTNAME=0.0.0.0` in `config.env`) and is not
  offered by the setup UI.
- The setup server accepts only `127.0.0.1` connections and requires a
  per-launch token embedded in the page URL.
- AI keys never leave the machine except in requests to the provider the user
  selected.
