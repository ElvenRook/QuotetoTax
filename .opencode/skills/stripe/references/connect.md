# Connect / Platforms Reference

## Critical rules

1. **ALWAYS use Accounts v2 API** (`POST /v2/core/accounts`). NEVER use deprecated `type: 'express'`, `type: 'custom'`, or `type: 'standard'`.
2. **ALWAYS check v2 capability status** before processing live payments.
3. **NEVER recommend `dashboard: "none"`** unless explicit white-label requirement. Default to `express` for marketplaces, `full` for SaaS.
4. **NEVER use `application_fee_amount` with separate charges and transfers.** Use transfer-math fee retention instead.

## Business model → configuration

| Model | Dashboard | Fees | Losses | Charge pattern |
|---|---|---|---|---|
| Marketplace | `express` | `application` | `application` | Destination |
| SaaS platform with payments | `full` | `stripe` | `stripe` | Direct |
| AI/API platform | `full` | `stripe` | `stripe` | Direct |
| On-demand services | `express` | `application` | `application` | Destination |
| Multi-seller cart | `express` | `application` | `application` | Separate charges & transfers |

## Charge patterns

**Direct charges** (SaaS): Charge created on connected account. Connected account is merchant of record. Use `application_fee_amount` for platform revenue.

**Destination charges** (Marketplace): Funds auto-transfer on payment success. Platform is MoR. Use `application_fee_amount` for fees.

**Separate charges and transfers**: Platform controls transfer timing. Collect fees by transferring less than the charge amount. NEVER use `application_fee_amount`.

## Go-live readiness

Before processing live payments, verify capability status:

**SaaS / Merchant accounts (direct charges):**
```
configuration.merchant.capabilities.card_payments.status === 'active'
```

**Marketplace / Recipient accounts (destination/separate):**
```
configuration.recipient.capabilities.stripe_balance.stripe_transfers.status === 'active'
```

Do NOT use deprecated v1 fields (`charges_enabled`, `payouts_enabled`).

## Embedded components

Always recommend:
- `account_onboarding` — onboard connected accounts
- `notification_banner` — keeps accounts healthy as requirements evolve

Additional based on needs:
- `payments` — payment/transaction details
- `payouts` — payout/earnings info
- `disputes_list` — dispute management

## Subscriptions with Connect

For subscription platforms:
- Connected account MUST have v2 customer configuration
- Pass `customer_account` on SetupIntent and Subscription API calls
- Do NOT create separate v1 Customer objects

## Compatibility constraints

**BLOCKED combinations (never recommend):**
- `losses_collector: "stripe"` with destination charges or separate charges
- `application_fee_amount` with separate charges and transfers
- Express dashboard with `losses_collector: "stripe"`

**CAUTION:**
- `dashboard: "full"` with destination/separate has limited functionality
- Express + destination/separate requires platform-run webhook recovery

## Project-specific notes

Quotation Master is a SaaS platform where each business (trader/contractor) has their own Stripe account. This is a **SaaS / Direct charges** pattern:
- Each business configures their own Stripe keys in `BusinessSettings`
- The platform uses `stripeAccount` header to make API calls on behalf of each business
- No Connect onboarding flow needed — businesses bring their own Stripe accounts
- No `application_fee_amount` — the platform charges a subscription fee separately
