import { describe, expect, it } from "vitest";
import {
  EXIT_RADIUS_MULTIPLIER,
  geofenceTransition,
  haversineDistanceMeters,
  isOutsideExitGeofence,
  isWithinGeofence,
} from "@/lib/geofence";

// Two points ~0.001° latitude apart at the equator ≈ 111.32 m
const SITE = { lat: 51.5074, lon: -0.1278 };

describe("haversineDistanceMeters", () => {
  it("returns 0 for identical points", () => {
    expect(haversineDistanceMeters(SITE.lat, SITE.lon, SITE.lat, SITE.lon)).toBe(0);
  });

  it("computes ~111 m for 0.001° latitude near the equator", () => {
    const d = haversineDistanceMeters(0, 0, 0.001, 0);
    expect(d).toBeGreaterThan(100);
    expect(d).toBeLessThan(120);
  });
});

describe("isWithinGeofence", () => {
  it("is true when distance is inside the radius", () => {
    expect(isWithinGeofence(SITE.lat, SITE.lon, SITE.lat, SITE.lon, 100)).toBe(true);
  });

  it("is false when distance exceeds the radius", () => {
    // ~222 m north of the site (0.002° lat)
    expect(isWithinGeofence(SITE.lat + 0.002, SITE.lon, SITE.lat, SITE.lon, 100)).toBe(false);
  });
});

describe("isOutsideExitGeofence", () => {
  it("uses 1.5× radius for the exit boundary", () => {
    expect(EXIT_RADIUS_MULTIPLIER).toBe(1.5);
  });

  it("is false just outside the enter radius (hysteresis holds)", () => {
    // ~111 m — outside 100 m enter radius but inside 150 m exit radius
    const d = haversineDistanceMeters(SITE.lat + 0.001, SITE.lon, SITE.lat, SITE.lon);
    expect(d).toBeGreaterThan(100);
    expect(d).toBeLessThan(150);
    expect(isOutsideExitGeofence(SITE.lat + 0.001, SITE.lon, SITE.lat, SITE.lon, 100)).toBe(false);
  });

  it("is true well beyond the exit radius", () => {
    expect(isOutsideExitGeofence(SITE.lat + 0.005, SITE.lon, SITE.lat, SITE.lon, 100)).toBe(true);
  });
});

describe("geofenceTransition", () => {
  const R = 100;

  it("transitions NONE → ENTER when entering the radius", () => {
    expect(geofenceTransition(false, 50, R)).toEqual({ inside: true, transition: "ENTER" });
  });

  it("stays ENTER (NONE) while comfortably inside", () => {
    expect(geofenceTransition(true, 50, R)).toEqual({ inside: true, transition: "NONE" });
  });

  it("holds inside (NONE) in the hysteresis band between enter and exit radius", () => {
    // 120 m > enter 100 but < exit 150 — must not exit
    expect(geofenceTransition(true, 120, R)).toEqual({ inside: true, transition: "NONE" });
  });

  it("transitions EXIT only beyond 1.5× radius", () => {
    expect(geofenceTransition(true, 151, R)).toEqual({ inside: false, transition: "EXIT" });
  });

  it("does not ENTER when already outside and far away", () => {
    expect(geofenceTransition(false, 500, R)).toEqual({ inside: false, transition: "NONE" });
  });

  it("can re-ENTER after an EXIT", () => {
    const afterExit = geofenceTransition(true, 200, R);
    expect(afterExit).toEqual({ inside: false, transition: "EXIT" });
    expect(geofenceTransition(afterExit.inside, 40, R)).toEqual({ inside: true, transition: "ENTER" });
  });
});
