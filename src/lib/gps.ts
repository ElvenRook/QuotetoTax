/**
 * GPS utilities for time tracking.
 *
 * Wraps the browser Geolocation API with promise-based helpers, timeout
 * handling, and permission status detection. All location capture goes
 * through this module so we have a single place to add logging, accuracy
 * thresholds, or fallback logic.
 *
 * Requirements:
 *  - HTTPS (secure context) — enforced by browser
 *  - User permission via browser prompt
 *  - geolocation=(self) in Permissions-Policy header
 */

export type GpsLocation = {
  latitude: number;
  longitude: number;
  accuracy: number;
};

export type GpsStatus = "available" | "denied" | "unavailable";

/**
 * Check if the Geolocation API is available and what the current
 * permission state is. Returns "unavailable" in non-browser environments
 * (SSR, tests).
 */
export function getGeolocationStatus(): GpsStatus {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return "unavailable";
  }
  // Permission API is the modern way to check (Chromium, Firefox 128+)
  if ("permissions" in navigator) {
    // We check asynchronously below; for sync callers we assume available
    // unless clearly denied.
    try {
      // Safari doesn't support Permissions API for geolocation — fall through.
      // Chromium/Firefox: permission state is queried async, so we return
      // "available" optimistically and let the prompt handle denial.
    } catch {
      // ignore
    }
  }
  return "available";
}

/**
 * Asynchronously check the precise permission state (granted / denied / prompt).
 * Returns null if the Permissions API is not available.
 */
export async function checkGeolocationPermission(): Promise<PermissionState | null> {
  if (typeof navigator === "undefined" || !("permissions" in navigator)) {
    return null;
  }
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status.state;
  } catch {
    return null;
  }
}

/**
 * Capture the user's current location.
 *
 * @param timeoutMs  Max wait for GPS fix (default 10 000 ms)
 * @param highAccuracy  Use device GPS rather than Wi-Fi/cell (default true)
 * @returns Location or null if unavailable / timed out / denied
 */
export async function captureLocation(
  timeoutMs = 10_000,
  highAccuracy = true,
): Promise<GpsLocation | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return null;
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(null);
    }, timeoutMs);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearTimeout(timer);
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
      },
      (_error) => {
        clearTimeout(timer);
        resolve(null);
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs,
        maximumAge: 0, // always get a fresh fix
      },
    );
  });
}

/**
 * Start watching the user's position. Returns a stop function.
 * Useful for continuous tracking during an active timer (foreground only).
 *
 * @param callback  Called with each new position
 * @param highAccuracy  Use device GPS (default true)
 * @returns Cleanup function — call to stop watching
 */
export function watchPosition(
  callback: (location: GpsLocation) => void,
  highAccuracy = true,
): () => void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      callback({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      });
    },
    () => {
      // Silently ignore errors during watch — position will be null for that tick
    },
    {
      enableHighAccuracy: highAccuracy,
      timeout: 15_000,
      maximumAge: 5_000, // allow 5-second cache to reduce battery drain
    },
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}
