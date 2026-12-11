import crypto from "node:crypto";
import { promisify } from "node:util";

/**
 * Password hashing for the installed copy's recovery command.
 *
 * Must stay byte-compatible with Better Auth's credential hashing
 * (`@better-auth/utils/password`, Node build): scrypt with N=16384, r=16, p=1,
 * dkLen=64 over the NFKC-normalised password and a 16-byte hex salt, stored as
 * `${saltHex}:${keyHex}`. The launcher deliberately imports only Node
 * built-ins, so the algorithm is mirrored here instead of importing Better
 * Auth (which lives in the app bundle, not the launcher).
 *
 * `tests/unit/installer-package.test.ts` hashes with this module and verifies
 * with the real `@better-auth/password` implementation, so drift fails CI.
 */
const scrypt = promisify(crypto.scrypt);

export const SCRYPT_PARAMS = Object.freeze({ N: 16384, r: 16, p: 1, dkLen: 64 });

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = await scrypt(String(password).normalize("NFKC"), salt, SCRYPT_PARAMS.dkLen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
    maxmem: 128 * SCRYPT_PARAMS.N * SCRYPT_PARAMS.r * 2,
  });
  return `${salt}:${key.toString("hex")}`;
}
