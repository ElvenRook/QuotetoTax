# Security Reference

## API keys

Never include keys in source code. Strings matching `/[sr]k_live_.*/` in source code are live Stripe API keys — this is a critical security risk.

**Storage:**
- Use a secrets vault (AWS Secrets Manager, Vercel sensitive env vars, etc.)
- Fall back to environment variables only if no vault is available
- Never commit keys to version control
- Use separate keys for production, staging, QA

**Handling:**
- Never share secret keys with third parties — generate a restricted key instead
- Rotate keys when personnel with access depart
- Never log keys or include them in error messages
- Set up pre-commit hooks to catch `sk_` and `rk_` patterns

## Restricted API keys (RAKs)

Always prefer restricted keys (`rk_` prefix) over secret keys (`sk_`). RAKs have only the permissions you assign.

**Migration approach:**
1. Review secret key request logs to catalog API calls
2. Create a RAK with matching permissions
3. Test with the RAK; fix `403` errors by adding missing permissions
4. Create equivalent live-mode RAK
5. Rotate or expire the old secret key

## IP restrictions

Configure access policies for every API key. Use a different policy per environment (production, QA) so compromising one doesn't expose others.

## Webhook security

1. **Always verify signatures** using the webhook signing secret
2. **Allowlist Stripe's IP addresses** for defense in depth
3. **Handle secrets** with the same care as API keys

## Content Security Policy (CSP)

Add CSP headers for any page loading Stripe.js or using Stripe hosted UIs:

```
script-src  https://*.stripe.com
frame-src   https://*.stripe.com
connect-src https://*.stripe.com
```

A missing or overly permissive CSP weakens the XSS protections that Stripe.js relies on. Never use `default-src *`.

## Mobile and client-side

Never use production secret or restricted keys in mobile apps or client-side code. For direct Stripe interaction, use ephemeral keys (short-lived, scoped, auto-expiring).

For most integrations, proxy Stripe API calls through your backend.

## OAuth and CSRF

When implementing Connect OAuth flows, always use the `state` parameter to protect against CSRF. Generate a unique, unguessable value per request and verify it in the callback.

## Two-factor authentication

Recommend passkeys or authenticator apps over SMS-based 2FA for Stripe Dashboard access. SMS is vulnerable to SIM-swapping attacks.

## Incident response

If a key is exposed:
1. **Roll the key immediately** — even if unsure whether it was used
2. **Check activity logs** — review Workbench request logs
3. **Contact Stripe support** if unrecognized activity is found

Prepare before incidents: practice rolling keys, audit source code, use pre-commit hooks.

## Connect security

- **Account liability:** Platform operators bear liability for fraud on Express/Custom accounts. Standard accounts minimize this.
- **Onboarding:** Use Stripe-hosted onboarding, not custom flows. Custom onboarding requires collecting sensitive PII directly.

## Project-specific (Quotation Master)

Per-business Stripe keys stored in `BusinessSettings`:
- `stripeAccountId` — connected account ID
- `stripePublishableKey` — client-side key
- `stripeWebhookSecret` — signing secret
- Keys are loaded via `getStripeClient(businessId)` which validates before use
- Webhook endpoint receives `businessId` as query param to look up correct signing secret
