-- Deduplicate InvoicePayment rows: keep oldest row per stripePaymentIntentId
DELETE FROM "InvoicePayment" WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "stripePaymentIntentId" ORDER BY "createdAt" ASC) AS "rn"
    FROM "InvoicePayment"
    WHERE "stripePaymentIntentId" IS NOT NULL
  ) WHERE "rn" > 1
);

-- Deduplicate EmailRecord rows: keep oldest row per (providerMessageId, provider)
DELETE FROM "EmailRecord" WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "providerMessageId", "provider" ORDER BY "createdAt" ASC) AS "rn"
    FROM "EmailRecord"
    WHERE "providerMessageId" IS NOT NULL
  ) WHERE "rn" > 1
);

-- Create unique index on InvoicePayment.stripePaymentIntentId
CREATE UNIQUE INDEX "InvoicePayment_stripePaymentIntentId_key" ON "InvoicePayment"("stripePaymentIntentId");

-- Create unique index on EmailRecord.(providerMessageId, provider)
CREATE UNIQUE INDEX "EmailRecord_providerMessageId_provider_key" ON "EmailRecord"("providerMessageId", "provider");
