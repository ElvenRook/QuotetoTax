import "server-only";

import { env, isSmsConfigured } from "@/lib/env";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";
import { getSmsConfig } from "@/server/sms-config";

// ----------------------------------------------------------------------------
// SMS Transport abstraction — Twilio API or generic HTTP API
// ----------------------------------------------------------------------------

export interface SmsMessage {
  to: string; // E.164 phone number
  body: string;
}

export interface SendSmsResult {
  providerMessageId: string | null;
}

export interface SmsTransport {
  /** Provider name stored on SmsRecord — "twilio" | "http". */
  readonly name: string;
  send(message: SmsMessage): Promise<SendSmsResult>;
}

let cached: SmsTransport | null = null;
let cachedProvider = "";

/** Build the active transport for the configured SMS_PROVIDER, or null when
 *  that provider is not configured. Cached per provider so a re-read picks up
 *  the current env without leaking stale credentials across config changes. */
export function buildTransport(provider: string = env.smsProvider): SmsTransport | null {
  if (provider === "http") return httpTransport();
  return twilioTransport();
}

export function getTransport(): SmsTransport | null {
  const provider = env.smsProvider;
  if (cached && cachedProvider === provider) return cached;
  cachedProvider = provider;
  cached = buildTransport(provider);
  return cached;
}

// ----------------------------------------------------------------------------
// Twilio — REST API (no SDK dependency — plain fetch)
// ----------------------------------------------------------------------------

function twilioTransport(): SmsTransport | null {
  if (!env.twilioAccountSid || !env.twilioAuthToken || !env.twilioFromNumber) return null;
  return {
    name: "twilio",
    async send(message) {
      const url = `https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`;
      const credentials = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString("base64");

      const body = new URLSearchParams({
        To: message.to,
        From: env.twilioFromNumber,
        Body: message.body,
      });

      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(`Twilio API error ${res.status}: ${text.slice(0, 300)}`);
        (err as { status?: number }).status = res.status;
        throw err;
      }

      const data = (await res.json().catch(() => null)) as { sid?: string } | null;
      return { providerMessageId: data?.sid ?? null };
    },
  };
}

// ----------------------------------------------------------------------------
// Generic HTTP API — POST { to, body } with Bearer token
// ----------------------------------------------------------------------------

function httpTransport(): SmsTransport | null {
  if (!env.smsHttpUrl) return null;
  return {
    name: "http",
    async send(message) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (env.smsHttpToken) {
        headers.Authorization = `Bearer ${env.smsHttpToken}`;
      }

      const res = await fetch(env.smsHttpUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ to: message.to, body: message.body }),
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(`SMS HTTP API error ${res.status}: ${text.slice(0, 300)}`);
        (err as { status?: number }).status = res.status;
        throw err;
      }

      const data = (await res.json().catch(() => null)) as { id?: string; sid?: string; messageId?: string } | null;
      return { providerMessageId: data?.id ?? data?.sid ?? data?.messageId ?? null };
    },
  };
}

// ----------------------------------------------------------------------------
// Resilience — circuit breaker + retry classification
// ----------------------------------------------------------------------------

/**
 * Fail-fast guard for SMS outages: after 3 consecutive failed sends the
 * breaker opens for 30s, so a down provider turns into an instant error
 * instead of a 10–30s hang per click. In-memory per process — single instance.
 */
export const smsBreaker = new CircuitBreaker({ threshold: 3, cooldownMs: 30_000 });

/** Human-readable failure message: outage vs configuration. */
export function smsFailureMessage(e: unknown): string {
  if (e instanceof CircuitOpenError) {
    return "SMS service is temporarily unavailable. Please try again in a few minutes.";
  }
  const status = (e as { status?: number }).status;
  if (typeof status === "number" && status >= 400 && status < 500 && status !== 429) {
    return "Failed to send SMS. Check the SMS provider credentials and phone number.";
  }
  return "Failed to send SMS. Check the SMS provider credentials and recipient phone number.";
}

/** Transient failures worth one retry: network errors, HTTP 429 and 5xx. */
export function smsRetryable(e: unknown): boolean {
  if (!(e instanceof Error)) return true;
  const code = (e as { code?: string }).code;
  if (
    typeof code === "string" &&
    ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS"].includes(code)
  ) {
    return true;
  }
  const causeCode = (e as { cause?: { code?: string } }).cause?.code;
  if (
    typeof causeCode === "string" &&
    ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(causeCode)
  ) {
    return true;
  }
  const status = (e as { status?: number }).status;
  if (typeof status === "number") return status === 429 || status >= 500;
  return false;
}

// ----------------------------------------------------------------------------
// Status — read-only provider info for settings page
// ---------------------------------------------------------------------------

/** Read-only status for the settings page — what provider is configured. */
export function smsStatus(): { configured: boolean; provider: string; from: string } {
  if (!isSmsConfigured()) {
    return { configured: false, provider: env.smsProvider, from: "" };
  }
  return {
    configured: true,
    provider: env.smsProvider,
    from: env.smsProvider === "twilio" ? env.twilioFromNumber : env.smsHttpUrl,
  };
}

// ----------------------------------------------------------------------------
// Business-aware transport — DB config first, env vars as fallback
// ----------------------------------------------------------------------------

function twilioTransportWith(accountSid: string, authToken: string, fromNumber: string): SmsTransport {
  return {
    name: "twilio",
    async send(message) {
      const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const credentials = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

      const body = new URLSearchParams({
        To: message.to,
        From: fromNumber,
        Body: message.body,
      });

      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(`Twilio API error ${res.status}: ${text.slice(0, 300)}`);
        (err as { status?: number }).status = res.status;
        throw err;
      }

      const data = (await res.json().catch(() => null)) as { sid?: string } | null;
      return { providerMessageId: data?.sid ?? null };
    },
  };
}

function httpTransportWith(httpUrl: string, httpToken: string): SmsTransport {
  return {
    name: "http",
    async send(message) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (httpToken) {
        headers.Authorization = `Bearer ${httpToken}`;
      }

      const res = await fetch(httpUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ to: message.to, body: message.body }),
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(`SMS HTTP API error ${res.status}: ${text.slice(0, 300)}`);
        (err as { status?: number }).status = res.status;
        throw err;
      }

      const data = (await res.json().catch(() => null)) as { id?: string; sid?: string; messageId?: string } | null;
      return { providerMessageId: data?.id ?? data?.sid ?? data?.messageId ?? null };
    },
  };
}

/**
 * Get SMS transport for a specific business.
 * Checks DB-stored config first, falls back to environment variables.
 */
export async function getTransportForBusiness(businessId: string): Promise<SmsTransport | null> {
  const dbConfig = await getSmsConfig(businessId);
  if (dbConfig) {
    if (dbConfig.provider === "http") {
      return httpTransportWith(dbConfig.accountSid, dbConfig.authToken);
    }
    return twilioTransportWith(dbConfig.accountSid, dbConfig.authToken, dbConfig.fromNumber);
  }
  return getTransport();
}

/**
 * SMS status for a specific business.
 * Checks DB-stored config first, falls back to environment variables.
 */
export async function smsStatusForBusiness(
  businessId: string,
): Promise<{ configured: boolean; provider: string; from: string }> {
  const dbConfig = await getSmsConfig(businessId);
  if (dbConfig) {
    return {
      configured: true,
      provider: dbConfig.provider,
      from: dbConfig.provider === "twilio" ? dbConfig.fromNumber : dbConfig.accountSid,
    };
  }
  return smsStatus();
}
