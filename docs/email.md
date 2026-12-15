# Email sending - provider setup

Quotation Master sends email (password resets, quotation/invoice PDFs) through
the business's own mailbox (Settings → Email) or, if none is saved, through one
of three instance-level transports chosen with `EMAIL_PROVIDER`:

- **`smtp`** (default) - any SMTP account: Gmail, Outlook.com, Microsoft 365,
  iCloud, Yahoo, Zoho, Proton, or your web host's mail server.
- **`resend`** - the Resend HTTP API. Use this when SMTP auth is blocked
  (common with Microsoft 365) or you don't have an SMTP account at all.
- **`e2e`** - test-only stub (Playwright): reports as configured and "sends"
  without any network I/O. Never set this in production.

## Settings → Email (recommended for most users)

Owners and admins connect the business's own mailbox at **Settings → Email**:

- **Gmail** - a 16-character App Password (2-Step Verification required); hosts
  are pinned to `smtp.gmail.com:465` and `imap.gmail.com:993`.
- **Outlook / Microsoft 365** - the mailbox password; the form warns when the
  tenant may have retired SMTP AUTH.
- **Custom** - any other provider or your own relay, with editable SMTP/IMAP
  host, port and security.

The account is stored per business and encrypted with AES-256-GCM (same key
scheme as OAuth tokens), and takes effect immediately - no restart. Quotation,
invoice and reminder email is sent through it, and the From address is the
business's own. The instance-level `EMAIL_*` variables below stay the fallback,
and are still what **account** mail (password reset, email verification) uses:
those flows run before any business is known.

Safety rails on the user-supplied hosts: only standard mail ports (25, 143,
465, 587, 993, 2525) are accepted, and the host must resolve to a public
address. Desktop installs (`QTT_INSTALLER=1`) may also reach a LAN relay; link-
local and cloud-metadata ranges stay blocked everywhere.

IMAP is optional. When enabled it verifies the mailbox credentials and can
append a copy of every sent document to the provider's Sent folder. The copy is
best-effort - a missing Sent folder never turns a successful send into an
error.

## Option A - SMTP

| Provider | Host | Port | Credentials |
| --- | --- | --- | --- |
| Gmail (free) | `smtp.gmail.com` | 587 | App Password (Google Account → Security → 2-Step Verification → App passwords) — never your normal password |
| Outlook.com / Hotmail | `smtp-mail.outlook.com` | 587 | App Password (account.live.com/proofs/manage) |
| Microsoft 365 business | see note below | — | — |
| iCloud Mail | `smtp.mail.me.com` | 587 | App Password (appleid.apple.com) |
| Yahoo | `smtp.mail.yahoo.com` | 465 | App Password (Account security) |
| Zoho | `smtp.zoho.eu` / `smtp.zoho.com` | 465 | normal mailbox password |
| Proton Mail (paid) | see Proton settings | — | Proton app password |
| Any web host | your host's SMTP | 465/587 | mailbox credentials |

Port 465 = implicit SSL, port 587 = STARTTLS — the app picks this up
automatically from `EMAIL_PORT`.

> **Microsoft 365 note:** Microsoft has been phasing out SMTP basic auth for
> business tenants. If `EMAIL_HOST="smtp.office365.com"` fails with an auth
> error, switch to Option B (Resend) instead — it needs no SMTP at all.

```env
EMAIL_PROVIDER="smtp"
EMAIL_HOST="smtp.gmail.com"
EMAIL_PORT="587"
EMAIL_USER="you@gmail.com"
EMAIL_PASS="<app password>"
EMAIL_FROM="you@gmail.com"
```

## Option B — Resend API

1. Sign up at https://resend.com (free tier: 100 emails/day, 3,000/month).
2. Add your domain and verify it (DNS records; `EMAIL_FROM` must be an address
   on that verified domain).
3. Create an API key, then:

```env
EMAIL_PROVIDER="resend"
RESEND_API_KEY="re_..."
EMAIL_FROM="quotes@yourdomain.com"
```

No SMTP host/port/user/pass needed. The app talks to `api.resend.com` directly.

## Delivery status webhooks (Resend only)

Resend can push delivery/open/bounce events back to the app (shown on
`EmailRecord` statuses and the audit trail):

1. Resend dashboard → Domains → your domain → Webhooks → Add webhook.
2. URL: `https://yourdomain.com/api/email/webhook/resend`
   (locally: `http://localhost:3000/api/email/webhook/resend`).
3. Copy the webhook's **signing secret** (`whsec_…`, shown once after
   creation) into `RESEND_WEBHOOK_SECRET` (falls back to `WEBHOOK_SECRET`
   if unset). Every delivery is verified with the Svix/Standard-Webhooks
   HMAC-SHA256 signature over the raw body, including the ±5 minute
   timestamp replay window — no auth mode to turn on in Resend.
4. Enable the `email.delivered`, `email.opened`, `email.bounced` and
   `email.complained` event types.

Legacy compatibility: deliveries **without** signature headers are still
accepted when they carry Resend's Basic auth (username `webhook`,
password = `WEBHOOK_SECRET`) — existing integrations keep working.
Replayed deliveries (same `svix-id`, or the same status for the same
message) are detected server-side and ignored; malformed payloads are
rejected with `400` instead of a silent `200`.

Events map to the existing status flow (`DELIVERED`/`OPENED`/`BOUNCED`/`FAILED`),
idempotently and never regressing a terminal state.

SMTP has no delivery webhooks — statuses stay `SENT`.

## Verifying your setup

Settings → **Email** shows the active account and offers **Test connection**
(SMTP AUTH, plus IMAP when enabled) and **Send test email** (rate-limited to
5/min). Settings → *Terms & email* shows a compact status with a link to it.
Or send a quotation from its review step and watch the send panel.

## Payment links, QR codes and inline images

Invoice emails (the initial send and every pre-due/overdue reminder) carry a
**payment card**: a QR code and an "Pay online" link. The QR is generated
server-side with the `qrcode` package and embedded directly in the message as a
`cid:` inline image — it is never hosted on an external image service, so it
works offline and in privacy mode.

- **SMTP:** nodemailer attachments with `cid` and `contentDisposition: "inline"`.
- **Resend:** the same bytes are sent in `attachments[]` with `content_id` +
  `content_type`, and the HTML references `cid:payment-qr`.
- The target is always the business's public share page (`/s/<token>#pay`),
  never a Stripe Checkout URL (those expire in about 24 hours). Invoice links
  are minted/reused with a lifetime that covers the due date (30–180 days).
- If QR generation ever fails, the email still sends with a plain payment link.
- A business can also paste **its own** payment page URL (Stripe Payment Link,
  PayPal, Square, etc.) under Settings → *Bank details* → *Your own payment
  link*; it then appears as a button on the share page and in the email text.

Only **issued, unpaid invoices** get this block — quotes, credit notes, drafts,
voided and fully paid invoices do not.

## WhatsApp sharing (not email)

The send panels can also share a quotation/invoice as a **link** (30-day
expiry, unguessable token) — via WhatsApp click-to-chat or copy-to-clipboard.
This needs no email configuration at all; it only requires the app's public
URL (`APP_URL`) to be reachable by the client.

## Known issues

**Follow-up work:** auth error-visibility fixes (done — `8aa12ce`),
exists-branch live proof (done 2026-09-23), test-account cleanup (done
2026-09-23), and security hardening (done 2026-09-23).

**Verification links may open in Microsoft Edge (Windows).** Clicking the
email-verification link from a mail client can hand the URL to Edge via the
Windows default-browser/protocol handler, even if Chrome is your day-to-day
browser. Two things to know:

- Verification still **succeeds server-side** regardless of which browser
  opens the link — a JSON response like `{"status":true,"user":null}` means
  the email is already verified. Just open the app URL and sign in normally.
- If you see that JSON instead of a redirect to the dashboard, it was caused
  by double HTML-escaping of the `callbackURL` query parameter in email HTML
  (fixed in `textToHtml` — hrefs are now entity-escaped exactly once).

Workaround for the browser hijack: Windows → Settings → Default apps →
Web browser → pick your preferred browser, or copy the link address into the
browser you want.