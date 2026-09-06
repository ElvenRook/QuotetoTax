/**
 * Distance calculation utilities for UK postcode-to-postcode mileage.
 *
 * Uses Haversine formula for straight-line distance and a 1.3× road multiplier
 * (UK standard estimate) to approximate driving distance.
 */

// ---------------------------------------------------------------------------
// UK postcode detection
// ---------------------------------------------------------------------------

/**
 * Matches most valid UK postcode formats.
 * Examples: SW1A 1AA, M1 1AE, EC1A 1BB, B1 1BB, W1A 1AX, BS1 1AA
 * Does NOT match partial postcodes (e.g. "SW1A") — requires full postcode.
 */
const UK_POSTCODE_RE =
  /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

/**
 * Returns true if the input looks like a full UK postcode.
 * Trims and normalises whitespace before checking.
 */
export function isLikelyPostcode(input: string): boolean {
  const trimmed = input.trim().replace(/\s+/g, " ");
  return UK_POSTCODE_RE.test(trimmed);
}

/**
 * Normalises a UK postcode for API lookups.
 * Uppercases, collapses internal whitespace to a single space.
 * Example: "sw1a1aa" → "SW1A 1AA", "m1  1ae" → "M1 1AE"
 */
export function normalisePostcode(input: string): string {
  const trimmed = input.trim().replace(/\s+/g, " ");
  const upper = trimmed.toUpperCase();
  // Insert space before the inward code if missing (e.g. "SW1A1AA" → "SW1A 1AA")
  if (upper.length >= 5 && !upper.includes(" ")) {
    return upper.slice(0, -3) + " " + upper.slice(-3);
  }
  return upper;
}

// ---------------------------------------------------------------------------
// Haversine distance
// ---------------------------------------------------------------------------

const EARTH_RADIUS_KM = 6371.0088;
const KM_TO_MILES = 1 / 1.60934;
const ROAD_MULTIPLIER = 1.3;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates the great-circle (straight-line) distance between two points
 * using the Haversine formula.
 *
 * @param lat1 Latitude of point 1 in decimal degrees
 * @param lon1 Longitude of point 1 in decimal degrees
 * @param lat2 Latitude of point 2 in decimal degrees
 * @param lon2 Longitude of point 2 in decimal degrees
 * @returns Distance in kilometres
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const φ1 = toRadians(lat1);
  const φ2 = toRadians(lat2);
  const Δφ = toRadians(lat2 - lat1);
  const Δλ = toRadians(lon2 - lon1);

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

/**
 * Converts a straight-line distance (km) to estimated driving distance (miles)
 * using the UK standard 1.3× road multiplier.
 *
 * @param straightLineKm Distance as-the-crow-flies in kilometres
 * @returns Estimated driving distance in miles, rounded to 1 decimal place
 */
export function roadDistanceMiles(straightLineKm: number): number {
  const miles = straightLineKm * ROAD_MULTIPLIER * KM_TO_MILES;
  return Math.round(miles * 10) / 10;
}
