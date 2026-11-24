import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { CookieTable, type StorageRow } from "@/components/legal/CookieTable";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Cookie & Storage Policy" };

/**
 * Cookie & Storage Policy — PECR (UK) + UK GDPR compliant inventory.
 * Every entry mirrors the code exactly; tests/unit/cookie-policy.test.ts
 * scans the source tree for cookie/localStorage/sessionStorage keys and
 * fails if any is missing from this page. Keep the two in sync.
 *
 * PECR applies to "storage and access technologies" (SATs), not only HTTP
 * cookies — hence the local/session storage and third-party sections.
 */

const COOKIES: StorageRow[] = [
  {
    name: "qtt.session_token",
    purpose:
      "Keeps you signed in to your account. Expires when you close the browser; the session also ends after 2 hours of inactivity or 12 hours absolute.",
    party: "First party",
    kind: "Cookie",
    duration: "Browser session (max 12h)",
  },
  {
    name: "qtt.session_data",
    purpose: "Caches your session so page loads don't hit the database on every request.",
    party: "First party",
    kind: "Cookie",
    duration: "60 seconds",
  },
  {
    name: "qtt.dont_remember",
    purpose: "Remembers that you chose “don't keep me signed in” for this sign-in attempt.",
    party: "First party",
    kind: "Cookie",
    duration: "Browser session",
  },
  {
    name: "qtt.two_factor",
    purpose: "Holds your in-progress two-factor authentication challenge until it is verified.",
    party: "First party",
    kind: "Cookie",
    duration: "Browser session",
  },
  {
    name: "qtt.trust_device",
    purpose:
      "Set only when you tick “trust this device” during 2FA, so you aren't challenged again on that browser.",
    party: "First party",
    kind: "Cookie",
    duration: "30 days",
  },
  {
    name: "qtt.portal-session",
    purpose:
      "Signs clients in to the self-service portal after they use an emailed magic link. Only set for portal clients.",
    party: "First party",
    kind: "Cookie",
    duration: "30 days",
  },
];

const LOCAL_STORAGE: StorageRow[] = [
  {
    name: "qtt.cookie-banner-dismissed",
    purpose: "Remembers that you dismissed the cookie notice so it isn't shown again.",
    party: "First party",
    kind: "localStorage",
    duration: "Until cleared",
  },
  {
    name: "qm_ua_warning_dismissed",
    purpose: "Remembers that you dismissed the “your session is about to expire” warning.",
    party: "First party",
    kind: "localStorage",
    duration: "Until cleared",
  },
  {
    name: "invoice-ssot-dismissed",
    purpose: "Remembers that you dismissed the invoice “single source of truth” note.",
    party: "First party",
    kind: "localStorage",
    duration: "Until cleared",
  },
  {
    name: "sa-intro-dismissed",
    purpose: "Remembers that you dismissed the self-assessment introduction card.",
    party: "First party",
    kind: "localStorage",
    duration: "Until cleared",
  },
];

const SESSION_STORAGE: StorageRow[] = [
  {
    name: "settings:section",
    purpose: "Remembers which Settings section you were on so returning to Settings restores it.",
    party: "First party",
    kind: "sessionStorage",
    duration: "Tab session",
  },
  {
    name: "tax-quarter-downloads",
    purpose: "Tracks which tax-quarter documents you have already downloaded in this tab.",
    party: "First party",
    kind: "sessionStorage",
    duration: "Tab session",
  },
];

export default function CookiesPage() {
  return (
    <LegalPage title="Cookie & Storage Policy" updated="November 2026" notice={null}>
      <LegalSection title="1. Our approach">
        <p>
          QuotetoTax uses <strong>strictly necessary</strong> storage and access technologies only. These
          keep you signed in, keep the service secure, and remember choices you have made in the interface.
        </p>
        <p>
          UK privacy regulations (PECR) apply more broadly than traditional HTTP cookies. They cover
          anything that stores information on, or accesses information from, your device — including
          cookies, local storage, session storage, tracking pixels, scripts and similar technologies. We
          call these <strong>storage and access technologies</strong>.
        </p>
        <p>
          We do <strong>not</strong> use advertising, analytics or cross-site tracking cookies. There are
          no third-party trackers on this site. Because everything we set is strictly necessary to provide
          the service you ask for, we do not require your consent for it under PECR — but we tell you about
          it anyway, and this page is the full inventory.
        </p>
        <p>
          We comply with PECR, the UK GDPR where personal data is processed, the Data Protection Act 2018,
          the Data (Use and Access) Act 2025, applicable ICO guidance and other applicable privacy
          legislation. We do not describe a technology as “strictly necessary” merely because it is
          convenient for us.
        </p>
      </LegalSection>

      <LegalSection title="2. Cookies">
        <CookieTable caption="Cookies set by QuotetoTax (first party)" rows={COOKIES} />
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          All cookies above are <strong>HttpOnly</strong> where the browser allows it (JavaScript cannot
          read them) and <strong>Secure</strong> when the site is served over HTTPS. Session cookies carry
          no <code className="mx-0.5">Max-Age</code> — they disappear when you close the browser.
        </p>
      </LegalSection>

      <LegalSection title="3. Local storage (your device)">
        <p>
          Local storage is similar to a cookie but lives only in your browser on this device. We use it to
          remember that you dismissed a notice, so we don&apos;t nag you. It is never sent to our servers
          and never used to track you across sites.
        </p>
        <CookieTable caption="localStorage keys" rows={LOCAL_STORAGE} />
      </LegalSection>

      <LegalSection title="4. Session storage (your device)">
        <p>
          Session storage lives only in the current browser tab and is discarded when the tab closes.
        </p>
        <CookieTable caption="sessionStorage keys" rows={SESSION_STORAGE} />
      </LegalSection>

      <LegalSection title="5. Technologies we do not use">
        <p>
          We do not use analytics, advertising or behavioural-tracking technologies. In particular, we do
          not use tracking pixels, advertising identifiers, cross-site or retargeting cookies, device
          fingerprinting for advertising, link decoration or navigational tracking, or IndexedDB for
          tracking. If we ever introduce a non-essential technology, we will update this page{" "}
          <strong>before</strong> it is enabled and ask for consent at that point where PECR requires it.
        </p>
      </LegalSection>

      <LegalSection title="6. Third-party technologies">
        <p>
          We do not allow third parties to set cookies or storage on this site. Four services may be
          involved in specific flows, and none of them tracks you across other sites:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Cloudflare Turnstile</strong> — an optional bot challenge on sign-in and password-reset
            forms. It is only loaded when the site operator has enabled it; it sets no cookies on our domain.
          </li>
          <li>
            <strong>Stripe</strong> — payment pages are hosted by Stripe. Any cookies Stripe sets are placed
            on Stripe&apos;s own domain during checkout, under Stripe&apos;s privacy policy.
          </li>
          <li>
            <strong>Google (sign-in)</strong> — if you choose “Continue with Google”, Google sets its own
            cookies on google.com during that hand-off, under Google&apos;s policies. We never receive Google
            cookies on our domain.
          </li>
          <li>
            <strong>Error monitoring</strong> — server-side only (no browser script), so it sets no cookies
            or storage on your device.
          </li>
        </ul>
        <p>
          We review third-party technologies before deployment, considering the provider, purpose, data
          collected, PECR and UK GDPR position, international transfers, retention, security and user
          rights. No third-party script is deployed merely because it is technically useful.
        </p>
      </LegalSection>

      <LegalSection title="7. Your choices and consent">
        <p>
          You can delete cookies and site data at any time through your browser settings (usually “Clear
          browsing data” → “Cookies and site data”, scoped to this site). Because session cookies are how
          sign-in works, deleting them signs you out — that is the intended control.
        </p>
        <p>
          Withdrawing consent is therefore simply clearing this site&apos;s data; nothing optional is left
          running afterwards. Blocking all cookies in your browser will prevent sign-in, so the service
          cannot be used with cookies fully disabled.
        </p>
        <p>
          Where consent is required in future, we will seek it before the technology is deployed. Consent
          will be freely given, specific, informed, unambiguous, appropriately granular, capable of being
          withdrawn, and recorded. The interface will not hide rejection, make acceptance materially easier
          than refusal, pre-tick optional consent, bundle unrelated purposes, or describe optional
          technology as necessary.
        </p>
        <p>
          Because the current inventory is strictly necessary, we do not keep a separate consent record
          for it. If we introduce opt-in technologies, we will retain enough information to demonstrate
          when consent was obtained, what purposes were presented, what choices were made, which notice
          version applied and when consent was withdrawn. We maintain this inventory and review it whenever
          a new script, analytics change, advertising change, infrastructure change, dependency or cookie is
          added.
        </p>
      </LegalSection>

      <LegalSection title="8. Changes and contact">
        <p>
          If we ever add analytics or any non-essential storage, we will update this page{" "}
          <strong>before</strong> it is enabled and ask for consent at that point. The date at the top shows
          when this page was last reviewed.
        </p>
        <p>
          Questions about cookies or storage: <strong>{env.supportEmail}</strong>. You can also complain
          to the UK Information Commissioner&apos;s Office (ico.org.uk).
        </p>
      </LegalSection>

      <p className="mt-8 text-xs text-slate-500 dark:text-zinc-400">
        Related:{" "}
        <Link href="/privacy" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
          Privacy Policy
        </Link>{" "}
        ·{" "}
        <Link href="/terms" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
          Terms of Service
        </Link>{" "}
        ·{" "}
        <Link href="/accessibility" className="font-medium text-primary-700 underline underline-offset-2 dark:text-primary-400">
          Accessibility
        </Link>
      </p>
    </LegalPage>
  );
}
