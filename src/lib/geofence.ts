/**
 * Geofence helpers for silent time-tracking auto check-in.
 *
 * Hysteresis (enter at radius, exit at 1.5×radius) stops a worker sitting on
 * the boundary from flickering the timer on and off with GPS jitter.
 */
import { haversineDistanceKm } from "@/lib/distance";

export const EXIT_RADIUS_MULTIPLIER = 1.5;

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  return haversineDistanceKm(lat1, lon1, lat2, lon2) * 1000;
}

export function isWithinGeofence(
  lat: number,
  lon: number,
  siteLat: number,
  siteLon: number,
  radiusMeters: number,
): boolean {
  return haversineDistanceMeters(lat, lon, siteLat, siteLon) <= radiusMeters;
}

/** Exit uses a 1.5× radius so boundary GPS jitter doesn't thrash the state. */
export function isOutsideExitGeofence(
  lat: number,
  lon: number,
  siteLat: number,
  siteLon: number,
  radiusMeters: number,
): boolean {
  return haversineDistanceMeters(lat, lon, siteLat, siteLon) > radiusMeters * EXIT_RADIUS_MULTIPLIER;
}

export type GeofenceTransition = "ENTER" | "EXIT" | "NONE";

/**
 * Given the previous hysteresis state and a new distance, returns the next
 * state plus whether it transitioned. `inside` starts as false (outside).
 */
export function geofenceTransition(
  prevInside: boolean,
  distanceMeters: number,
  radiusMeters: number,
): { inside: boolean; transition: GeofenceTransition } {
  if (!prevInside && distanceMeters <= radiusMeters) {
    return { inside: true, transition: "ENTER" };
  }
  if (prevInside && distanceMeters > radiusMeters * EXIT_RADIUS_MULTIPLIER) {
    return { inside: false, transition: "EXIT" };
  }
  return { inside: prevInside, transition: "NONE" };
}
