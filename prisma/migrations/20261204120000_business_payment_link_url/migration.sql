-- Bring-your-own payment link shown on the public invoice page and invoice emails.
ALTER TABLE "BusinessSettings" ADD COLUMN     "paymentLinkUrl" TEXT;
