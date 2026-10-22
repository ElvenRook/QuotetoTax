-- AlterTable
ALTER TABLE "JobCosting" ADD COLUMN     "siteGeocodedAt" TIMESTAMP(3),
ADD COLUMN     "siteLatitude" DOUBLE PRECISION,
ADD COLUMN     "siteLongitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "TimeTrackingSettings" ADD COLUMN     "geofenceEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "geofenceRadiusMeters" INTEGER NOT NULL DEFAULT 100;
