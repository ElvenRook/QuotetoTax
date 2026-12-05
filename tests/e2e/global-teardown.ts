import type { FullConfig } from "@playwright/test";
import { restoreOwnerMfa } from "./mfa-snapshot";

/**
 * Restore the seed owner's authenticator that was enrolled before this run.
 *
 * global-setup deliberately replaces it with a deterministic test factor; this
 * puts the developer's own factor back so local E2E runs stop invalidating the
 * entry in their authenticator app. Cleanup must never turn a green suite red,
 * but it must be loud: if this fails, the owner is left on the E2E secret.
 */
export default async function globalTeardown(_config: FullConfig) {
  try {
    const restored = await restoreOwnerMfa();
    if (restored) {
      console.log("globalTeardown: restored the owner's pre-run MFA factor");
    } else {
      console.warn("globalTeardown: no MFA snapshot found — owner's factor left as enrolled");
    }
  } catch (error) {
    console.error(
      "globalTeardown: failed to restore the owner's MFA factor. " +
        "The seed owner is still on the E2E-enrolled secret; re-enrol or run `npm run auth:reset-mfa`.",
      error,
    );
  }
}
