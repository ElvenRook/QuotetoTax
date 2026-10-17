import "server-only";

/**
 * Server-side UK address search for form autofill (clients, later quotes).
 *
 * - Full/postcode queries → Postcodes.io (free, no API key) for city/county
 * - Free-text queries (e.g. first line of address) → Nominatim / OpenStreetMap
 *   (free, fair-use: 1 req/sec, proper User-Agent) for full address candidates
 * - Results cached in-memory (24 h TTL); all failures degrade to empty results
 *   — manual typing always remains the fallback.
 */

import { isLikelyPostcode, normalisePostcode } from "@/lib/distance";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AddressCandidate {
  line1: string;
  line2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  /** Human-readable one-line summary for result lists. */
  label: string;
  source: "postcodes-io" | "nominatim";
}

// ---------------------------------------------------------------------------
// In-memory cache (per query string)
// ---------------------------------------------------------------------------

interface CacheEntry {
  results: AddressCandidate[];
  expiresAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const cache = new Map<string, CacheEntry>();

function cacheKey(query: string): string {
  return query.trim().toLowerCase();
}

function getFromCache(query: string): AddressCandidate[] | null {
  const entry = cache.get(cacheKey(query));
  if (entry && entry.expiresAt > Date.now()) return entry.results;
  if (entry) cache.delete(cacheKey(query));
  return null;
}

function setCache(query: string, results: AddressCandidate[]): void {
  if (results.length === 0) return; // don't cache misses
  cache.set(cacheKey(query), {
    results,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

// ---------------------------------------------------------------------------
// Postcodes.io — postcode validation + admin area enrichment
// ---------------------------------------------------------------------------

const POSTCODES_IO_URL = "https://api.postcodes.io/postcodes";

interface PostcodesIoSingleResult {
  status: number;
  result: {
    postcode: string;
    admin_district: string | string[];
    admin_county: string | string[];
    admin_district_council?: string;
  } | null;
}

function firstOf(value: string | string[] | undefined | null): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * Look up a single full UK postcode via Postcodes.io.
 * Returns null when the postcode is unknown/invalid or the API is unreachable.
 */
export async function lookupPostcode(
  postcode: string,
): Promise<{ postcode: string; city: string | null; county: string | null } | null> {
  if (!isLikelyPostcode(postcode)) return null;
  const normalised = normalisePostcode(postcode);

  try {
    const res = await fetch(`${POSTCODES_IO_URL}/${encodeURIComponent(normalised)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as PostcodesIoSingleResult;
    if (!data.result) return null;

    return {
      postcode: data.result.postcode ?? normalised,
      city: firstOf(data.result.admin_district),
      county: firstOf(data.result.admin_county),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Nominatim — free-text address search
// ---------------------------------------------------------------------------

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_USER_AGENT = "QuotetoTax-AddressLookup/1.0 (client-address-autofill)";
const NOMINATIM_MAX_RESULTS = 5;

/** Simple 1-per-second rate limiter shared across the module. */
let lastNominatimCall = 0;

async function waitForNominatimSlot(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastNominatimCall;
  if (elapsed < 1000) {
    await new Promise((r) => setTimeout(r, 1000 - elapsed));
  }
  lastNominatimCall = Date.now();
}

interface NominatimAddress {
  house_number?: string;
  road?: string;
  pedestrian?: string;
  footway?: string;
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  postcode?: string;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  address: NominatimAddress;
}

function joinHouseAndRoad(a: NominatimAddress): string {
  const road = a.road ?? a.pedestrian ?? a.footway ?? "";
  if (!road) return a.house_number ?? "";
  return a.house_number ? `${a.house_number} ${road}` : road;
}

function mapNominatimResult(r: NominatimResult): AddressCandidate | null {
  const a = r.address ?? {};
  const line1 = joinHouseAndRoad(a);
  const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? null;
  const line2 = a.suburb ?? a.neighbourhood ?? a.quarter ?? null;
  const postcode = a.postcode ? normalisePostcode(a.postcode) : null;

  // Skip results with no usable street component (e.g. bare postcode areas).
  if (!line1 && !line2 && !city) return null;

  const labelParts = [line1 || line2 || city, line2 && line1 ? line2 : null, city, postcode].filter(
    (p): p is string => Boolean(p),
  );

  return {
    line1: line1 || line2 || city || "",
    line2: line1 && line2 ? line2 : null,
    city,
    county: a.county ?? a.state_district ?? null,
    postcode,
    label: labelParts.join(", "),
    source: "nominatim",
  };
}

async function nominatimSearch(query: string): Promise<AddressCandidate[]> {
  await waitForNominatimSlot();

  try {
    const params = new URLSearchParams({
      q: query,
      format: "jsonv2",
      addressdetails: "1",
      limit: String(NOMINATIM_MAX_RESULTS),
      countrycodes: "gb",
    });

    const res = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: { "User-Agent": NOMINATIM_USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) return [];

    const results = (await res.json()) as NominatimResult[];
    if (!Array.isArray(results)) return [];

    const seen = new Set<string>();
    const candidates: AddressCandidate[] = [];
    for (const r of results) {
      const mapped = mapNominatimResult(r);
      if (!mapped) continue;
      const dedupeKey = mapped.label.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      candidates.push(mapped);
    }
    return candidates;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Search for UK address candidates from a free-text query.
 *
 * - A full postcode query returns a single Postcodes.io candidate
 *   (city/county/postcode — street lines stay manual; PAF house lists are
 *   licensed data and not available free).
 * - Anything else is searched via Nominatim and mapped to address parts.
 *
 * Never throws — returns [] on any failure so callers degrade to manual entry.
 */
export async function searchAddresses(query: string): Promise<AddressCandidate[]> {
  const q = query.trim().replace(/\s+/g, " ");
  if (q.length < 2 || q.length > 120) return [];

  const cached = getFromCache(q);
  if (cached) return cached;

  let results: AddressCandidate[] = [];

  if (isLikelyPostcode(q)) {
    const postcode = await lookupPostcode(q);
    if (postcode) {
      results = [
        {
          line1: "",
          line2: null,
          city: postcode.city,
          county: postcode.county,
          postcode: postcode.postcode,
          label: [postcode.postcode, postcode.city, postcode.county].filter(Boolean).join(", "),
          source: "postcodes-io",
        },
      ];
    }
    // A postcode-only search can't list houses (PAF data) — fall through to
    // Nominatim as well so a "postcode + street word" style query still works
    // when the regex doesn't match (e.g. partial postcodes).
    if (results.length === 0) {
      results = await nominatimSearch(q);
    }
  } else {
    results = await nominatimSearch(q);
  }

  setCache(q, results);
  return results;
}
