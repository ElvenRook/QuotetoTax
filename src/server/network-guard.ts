import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import net from "node:net";

import { ApiError } from "@/server/errors";
import { isInstallerManaged } from "@/lib/env";

// ---------------------------------------------------------------------------
// SSRF guard for user-supplied mail hosts
// ---------------------------------------------------------------------------
//
// A business admin can point SMTP/IMAP at any hostname. Without a guard that
// turns the mail settings into a port scanner for the private network
// (10/8, 192.168/16, cloud metadata at 169.254.169.254, …).
//
// Two layers:
//  1. `assertSafeMailHost` at save time and a fresh DNS resolve whenever a
//     transport is built, so a hostname that changes after saving cannot reach
//     the private network (the transport connects to the validated address).
//  2. IMAP connects to the resolved address too (`servername` keeps SNI and
//     certificate validation on the provider's host name).
//
// Desktop installs legitimately use a LAN relay or a local MailHog, so
// `QTT_INSTALLER=1` may reach private/loopback addresses. Link-local and
// cloud-metadata ranges stay blocked everywhere.

const METADATA_HOSTS = new Set([
  "169.254.169.254",
  "100.100.100.200",
  "fd00:ec2::254",
]);

const BLOCKED_MESSAGE =
  "That mail server address isn’t allowed. Use the host name your email provider gave you.";

function normalizeHost(host: string): string {
  let value = host.trim().toLowerCase();
  if (value.startsWith("[") && value.endsWith("]")) value = value.slice(1, -1);
  if (value.endsWith(".")) value = value.slice(0, -1);
  return value;
}

function ipv4ToOctets(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => Number(part));
  return octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? octets : null;
}

function embeddedIpv4(address: string): string | null {
  // Only IPv6 forms can embed an IPv4 address; a plain IPv4 string is returned
  // as-is by `net.isIP` and must not recurse.
  if (net.isIP(address) === 4) return null;
  // ::ffff:10.0.0.1 (IPv4-mapped) and ::ffff:0:10.0.0.1
  const lower = address.toLowerCase();
  const dotted = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
  if (dotted) return dotted[1] ?? null;
  return null;
}

/** True for loopback, private, link-local, CGNAT and other non-public spaces. */
export function isPrivateAddress(address: string): boolean {
  const mapped = embeddedIpv4(address);
  if (mapped) return isPrivateAddress(mapped);

  const family = net.isIP(address);
  if (family === 4) {
    const octets = ipv4ToOctets(address);
    if (!octets) return true;
    const [a, b] = octets as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true; // 192.0.0.0/24 + 192.0.2.0/24
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && (b === 51 || b === 100)) return true;
    if (a === 203 && b === 0) return true;
    if (a >= 224) return true; // multicast + reserved + broadcast
    return false;
  }

  if (family === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA fc00::/7
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true;
    if (lower.startsWith("ff")) return true; // multicast ff00::/8
    if (lower.startsWith("2001:db8:")) return true; // documentation
    if (lower.startsWith("64:ff9b:")) return true; // NAT64
    return false;
  }

  return true;
}

/** Link-local, metadata and reserved ranges — blocked even on a desktop install. */
function isAlwaysBlocked(address: string): boolean {
  if (METADATA_HOSTS.has(address.toLowerCase())) return true;
  const mapped = embeddedIpv4(address);
  if (mapped) return isAlwaysBlocked(mapped);
  const family = net.isIP(address);
  if (family === 4) {
    const octets = ipv4ToOctets(address);
    if (!octets) return true;
    const [a, b] = octets as [number, number, number, number];
    // Metadata sits inside link-local; 0/8 and multicast/reserved are never a mail server.
    if (a === 169 && b === 254) return true;
    if (a === 0 || a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true;
    if (lower.startsWith("ff") || lower === "fd00:ec2::254") return true;
    return false;
  }
  return true;
}

function hostAllowed(address: string, allowPrivate: boolean): boolean {
  if (isAlwaysBlocked(address)) return false;
  if (allowPrivate) return true;
  return !isPrivateAddress(address);
}

/** Syntax check — no scheme, path, credentials or whitespace. */
export function assertValidMailHostname(host: string, options: { allowPrivate?: boolean } = {}): string {
  const normalized = normalizeHost(host);
  if (!normalized) throw new ApiError("Enter the mail server host name.", 400);
  if (normalized.length > 253) throw new ApiError("That mail server host name is too long.", 400);
  if (/[\s/@\\]/.test(normalized) || normalized.includes("://")) {
    throw new ApiError("Enter only the host name, for example smtp.example.com.", 400);
  }

  const family = net.isIP(normalized);
  if (family) {
    if (!hostAllowed(normalized, Boolean(options.allowPrivate))) {
      throw new ApiError(BLOCKED_MESSAGE, 400);
    }
    return normalized;
  }

  const labels = normalized.split(".");
  const labelRe = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
  if (!labels.every((label) => labelRe.test(label))) {
    throw new ApiError("Enter a valid mail server host name, for example smtp.example.com.", 400);
  }
  // Single-label names resolve through DNS search domains and reach intranet
  // hosts. They are legitimate only for a desktop install with a LAN relay.
  if (labels.length === 1 && !options.allowPrivate) {
    throw new ApiError(BLOCKED_MESSAGE, 400);
  }
  return normalized;
}

export interface ResolvedMailHost {
  host: string;
  address: string;
  family: number;
}

/**
 * Validate a host and resolve it. Returns the address to connect to; callers
 * pass `host` as the TLS servername so certificate validation still uses the
 * provider's name.
 */
export async function resolveMailHost(
  host: string,
  options: { allowPrivate?: boolean } = {},
): Promise<ResolvedMailHost> {
  const normalized = assertValidMailHostname(host, options);
  const family = net.isIP(normalized);
  if (family) return { host: normalized, address: normalized, family };

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dnsLookup(normalized, { all: true, verbatim: true });
  } catch {
    throw new ApiError(`Could not look up ${normalized}. Check the host name and your connection.`, 400);
  }
  if (!addresses.length) {
    throw new ApiError(`Could not look up ${normalized}. Check the host name.`, 400);
  }
  // A hostname resolving to any blocked address is rejected outright: a
  // mixed record would otherwise let a rebind choose the private one.
  for (const address of addresses) {
    if (!hostAllowed(address.address, Boolean(options.allowPrivate))) {
      throw new ApiError(BLOCKED_MESSAGE, 400);
    }
  }
  return { host: normalized, address: addresses[0].address, family: addresses[0].family };
}

/** Whether user-supplied hosts may reach a private/LAN address. */
export function allowPrivateMailHosts(): boolean {
  return isInstallerManaged();
}
