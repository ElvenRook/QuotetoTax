-- Mandatory MFA + FIDO2 passkeys.
--
-- Session.mfaVerified is the per-session second-factor marker the app gate
-- reads (see src/server/session.ts). It defaults to false so every session
-- created by a path that has not proven a second factor is treated as
-- pending — the fail-safe direction.

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "mfaMethod" TEXT,
ADD COLUMN     "mfaVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mfaVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "passkey" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "publicKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "credentialID" TEXT NOT NULL,
    "counter" INTEGER NOT NULL,
    "deviceType" TEXT NOT NULL,
    "backedUp" BOOLEAN NOT NULL,
    "transports" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aaguid" TEXT,

    CONSTRAINT "passkey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "passkey_credentialID_key" ON "passkey"("credentialID");

-- CreateIndex
CREATE INDEX "passkey_userId_idx" ON "passkey"("userId");

-- AddForeignKey
ALTER TABLE "passkey" ADD CONSTRAINT "passkey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Cutover: grandfather sessions that already exist when this migration runs.
--
-- Mandatory MFA ships as a hard cutover, but forcing every signed-in user to
-- re-authenticate mid-task would be a self-inflicted denial of service. These
-- sessions were never MFA-gated before this release, so marking them verified
-- is not a regression — it just lets them run out naturally. The window is
-- bounded by SESSION_MAX_AGE (12 hours, absolute, never extended), after which
-- every session in existence was created after the cutover and carries the
-- correct value.
--
-- Sessions created after this statement are unaffected: the column default
-- (false) applies, and only a successful TOTP / backup-code / passkey
-- ceremony flips them.
UPDATE "Session"
SET "mfaVerified" = true,
    "mfaVerifiedAt" = now(),
    "mfaMethod" = 'legacy'
WHERE "mfaVerified" = false;
