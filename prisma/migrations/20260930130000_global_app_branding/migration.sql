CREATE TABLE "AppBranding" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "logoData" BYTEA,
    "logoMimeType" TEXT,
    "logoSizeBytes" INTEGER,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppBranding_pkey" PRIMARY KEY ("id")
);