import { db } from "@/server/db";

export interface BankTransferDetails {
  bankName: string | null;
  sortCode: string | null;
  accountNumber: string | null;
  accountName: string | null;
  paymentReference: string;
  instructions: string;
}

export async function getBankTransferDetails(
  businessId: string,
  invoiceNumber: string,
): Promise<BankTransferDetails | null> {
  const settings = await db.businessSettings.findUnique({
    where: { businessId },
  });

  if (!settings?.bankSortCode || !settings.bankAccountNumber) {
    return null;
  }

  const paymentReference = settings.bankPaymentReference
    ? `${settings.bankPaymentReference}/${invoiceNumber}`
    : invoiceNumber;

  return {
    bankName: settings.bankName ?? null,
    sortCode: settings.bankSortCode,
    accountNumber: settings.bankAccountNumber,
    accountName: settings.bankAccountName ?? null,
    paymentReference,
    instructions: [
      `Please make payment via Faster Payment (FPS) or CHAPS.`,
      `Sort Code: ${settings.bankSortCode}`,
      `Account Number: ${settings.bankAccountNumber}`,
      settings.bankAccountName ? `Account Name: ${settings.bankAccountName}` : null,
      `Payment Reference: ${paymentReference}`,
      `Please ensure the exact amount and reference are used to ensure prompt allocation.`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
