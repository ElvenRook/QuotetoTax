import "server-only";

/**
 * Server-side geocoding service.
 *
 * - UK postcodes → Postcodes.io (free, no API key, bulk endpoint)
 * - Free-text addresses → Nominatim / OpenStreetMap (free, 1 req/sec limit)
 * - Results are cached in-memory (24 h TTL)
 */

import { isLikelyPostcode, normalisePostcode } from "@/lib/distance";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GeocodedPoint {
  input: string;
  lat: number;
  lng: number;
  source: "postcode" | "nominatim";
}

// ---------------------------------------------------------------------------
// In-memory cache
// ---------------------------------------------------------------------------

interface CacheEntry {
  point: GeocodedPoint;
  expiresAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const cache = new Map<string, CacheEntry>();

function cacheKey(input: string): string {
  return input.trim().toLowerCase();
}

function getFromCache(input: string): GeocodedPoint | null {
  const entry = cache.get(cacheKey(input));
  if (entry && entry.expiresAt > Date.now()) return entry.point;
  if (entry) cache.delete(cacheKey(input));
  return null;
}

function setCache(input: string, point: GeocodedPoint): void {
  cache.set(cacheKey(input), {
    point,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

// ---------------------------------------------------------------------------
// Postcodes.io — UK postcode geocoding
// ---------------------------------------------------------------------------

const POSTCODES_IO_URL = "https://api.postcodes.io/postcodes";

interface PostcodesIoResult {
  query: string;
  result: {
    postcode: string;
    latitude: number;
    longitude: number;
  } | null;
}

/**
 * Look up lat/lng for an array of UK postcodes via Postcodes.io bulk endpoint.
 * Returns a Map from normalised postcode → { lat, lng }.
 * Silently skips postcodes that are not found.
 */
async function lookupPostcodes(
  postcodes: string[],
): Promise<Map<string, { lat: number; lng: number }>> {
  const result = new Map<string, { lat: number; lng: number }>();
  if (postcodes.length === 0) return result;

  const normalised = postcodes.map(normalisePostcode);

  try {
    const res = await fetch(POSTCODES_IO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postcodes: normalised }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) return result;

    const data = (await res.json()) as {
      status: number;
      result: PostcodesIoResult[];
    };

    for (const item of data.result ?? []) {
      if (item.result) {
        result.set(item.query.toUpperCase().replace(/\s+/g, " "), {
          lat: item.result.latitude,
          lng: item.result.longitude,
        });
      }
    }
  } catch {
    // Postcodes.io unreachable — fall through gracefully
  }

  return result;
}

// ---------------------------------------------------------------------------
// Nominatim — free-text address geocoding
// ---------------------------------------------------------------------------

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const NOMINATIM_USER_AGENT = "QuotationMaster-Mileage/1.0 (mileage-calculation)";

/** Simple 1-per-second rate limiter for Nominatim. */
let lastNominatimCall = 0;

async function waitForNominatimSlot(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastNominatimCall;
  if (elapsed < 1000) {
    await new Promise((r) => setTimeout(r, 1000 - elapsed));
  }
  lastNominatimCall = Date.now();
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

/**
 * Geocode a free-text UK address via Nominatim.
 * Returns { lat, lng } or null if not found.
 */
async function nominatimLookup(
  address: string,
): Promise<{ lat: number; lng: number } | null> {
  await waitForNominatimSlot();

  try {
    const params = new URLSearchParams({
      q: address,
      format: "json",
      limit: "1",
      countrycodes: "gb",
    });

    const res = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: { "User-Agent": NOMINATIM_USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) return null;

    const results = (await res.json()) as NominatimResult[];
    if (results.length === 0) return null;

    const lat = parseFloat(results[0].lat);
    const lng = parseFloat(results[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return { lat, lng };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Geocode an array of addresses (postcodes or free-text).
 * Postcodes are batched into a single Postcodes.io call.
 * Free-text addresses are geocoded individually via Nominatim.
 * Results are cached for 24 hours.
 */
export async function geocodeAddresses(
  addresses: string[],
): Promise<(GeocodedPoint | null)[]> {
  const results: (GeocodedPoint | null)[] = new Array(addresses.length).fill(null);

  // 1. Check cache and separate into postcode vs free-text buckets
  const postcodeIndices: number[] = [];
  const freeTextIndices: number[] = [];

  for (let i = 0; i < addresses.length; i++) {
    const addr = addresses[i]?.trim();
    if (!addr) continue;

    const cached = getFromCache(addr);
    if (cached) {
      results[i] = cached;
      continue;
    }

    if (isLikelyPostcode(addr)) {
      postcodeIndices.push(i);
    } else {
      freeTextIndices.push(i);
    }
  }

  // 2. Batch-postcode lookup via Postcodes.io (single API call)
  if (postcodeIndices.length > 0) {
    const postcodes = postcodeIndices.map((i) => addresses[i]!.trim());
    const postcodeResults = await lookupPostcodes(postcodes);

    for (let j = 0; j < postcodeIndices.length; j++) {
      const idx = postcodeIndices[j]!;
      const input = addresses[idx]!.trim();
      const normalised = normalisePostcode(input);
      const found = postcodeResults.get(normalised);

      if (found) {
        const point: GeocodedPoint = {
          input,
          lat: found.lat,
          lng: found.lng,
          source: "postcode",
        };
        results[idx] = point;
        setCache(input, point);
      }
    }
  }

  // 3. Free-text lookups via Nominatim (one at a time, rate-limited)
  for (const idx of freeTextIndices) {
    const input = addresses[idx]!.trim();
    const found = await nominatimLookup(input);

    if (found) {
      const point: GeocodedPoint = {
        input,
        lat: found.lat,
        lng: found.lng,
        source: "nominatim",
      };
      results[idx] = point;
      setCache(input, point);
    }
  }

  return results;
}
