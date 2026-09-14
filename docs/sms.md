# SMS Integration

Quotation Master supports SMS notifications via **Twilio** or any generic HTTP API provider. SMS is optional — email remains the default communication channel.

## Setup

### Twilio (recommended)

1. Create a [Twilio account](https://www.twilio.com/try-twilio)
2. Get a Twilio phone number (UK numbers start +44)
3. Set environment variables:

```env
SMS_PROVIDER=twilio
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_FROM_NUMBER=+447XXXXXXXXX
```

### Generic HTTP API

For any provider that accepts `POST { to, body }` with Bearer auth:

```env
SMS_PROVIDER=http
SMS_HTTP_URL=https://api.example.com/sms
SMS_HTTP_TOKEN=your_api_token
```

## Testing

1. Go to **Settings → Terms & Notifications**
2. Scroll to the **SMS provider** card
3. Enter your phone number and click **Send test SMS**

## How SMS is Used

### Quotation & Invoice Send Panels

When sending a quotation or invoice, you'll see three options:

- **Email** — sends the PDF as an email attachment
- **WhatsApp** — opens WhatsApp with a pre-filled message containing a share link
- **SMS** — sends an SMS with a share link directly

SMS uses the client's phone number from the Client record. The phone number must include the country code (e.g. +44…).

### Transactional SMS

The following events can trigger SMS notifications:

| Event | Recipient | Description |
|---|---|---|
| Quotation sent | Client | Share link to view/accept quotation |
| Quotation accepted | Business owner | Notification of acceptance |
| Quotation declined | Business owner | Notification of decline |
| Invoice sent | Client | Share link to view/pay invoice |
| Payment reminder | Client | Reminder with payment link |

### Status Tracking

All SMS messages are logged in the `SmsRecord` table with status tracking:

- `PENDING` → `SENDING` → `SENT` → `DELIVERED`
- `FAILED` (with error message)

## Architecture

SMS follows the same transport abstraction pattern as email:

- **Transport layer** (`src/server/sms-transport.ts`): provider-agnostic interface with circuit breaker and retry
- **Senders** (`src/server/sms-senders.ts`): transactional SMS functions (fire-and-forget for notifications, throw-on-failure for client-facing sends)
- **Records** (`SmsRecord` in Prisma): full audit trail with GDPR retention

### Resilience

- **Circuit breaker**: 3 consecutive failures → 30s cooldown
- **Retry**: 3 attempts with exponential backoff (300ms–2s, jittered)
- **Transient classification**: network errors, HTTP 429/5xx are retried; auth errors and 4xx are not

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `SMS_PROVIDER` | No | `twilio` | `twilio` or `http` |
| `TWILIO_ACCOUNT_SID` | For Twilio | — | Twilio account SID |
| `TWILIO_AUTH_TOKEN` | For Twilio | — | Twilio auth token |
| `TWILIO_FROM_NUMBER` | For Twilio | — | Twilio phone number (E.164) |
| `SMS_HTTP_URL` | For HTTP | — | Generic API endpoint URL |
| `SMS_HTTP_TOKEN` | No | — | Bearer token for HTTP API |
