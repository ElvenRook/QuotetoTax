import { db } from "@/server/db";

export async function recordStripePayment(params: {
  businessId: string;
  invoiceId: string;
  amountPence: number;
  stripeSessionId?: string;
  stripePaymentIntentId: string;
  paymentRef: string;
  recordedById?: string;
  organizationId?: string;
}): Promise<{
  success: boolean;
  paymentId?: string;
  reason?: string;
}> {
  const {
    businessId,
    invoiceId,
    amountPence,
    stripeSessionId,
    stripePaymentIntentId,
    paymentRef,
    recordedById,
    organizationId,
  } = params;

  const existing = await db.invoicePayment.findFirst({
    where: { stripePaymentIntentId },
  });

  if (existing) {
    return { success: false, paymentId: existing.id, reason: "Payment already recorded" };
  }

  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    include: { payments: true },
  });

  if (!invoice) {
    return { success: false, reason: "Invoice not found" };
  }

  // For webhook-initiated payments without a recordedById, use the business owner
  let recorderId = recordedById;
  if (!recorderId) {
    const business = await db.business.findFirst({
      where: { id: businessId },
      select: { ownerId: true },
    });
    recorderId = business?.ownerId;
  }

  if (!recorderId) {
    return { success: false, reason: "No valid recorder user found" };
  }

  await db.invoicePayment.create({
    data: {
      businessId,
      organizationId: invoice.organizationId ?? organizationId ?? null,
      invoiceId,
      amountPence: BigInt(amountPence),
      method: "stripe",
      paymentRef,
      notes: `Stripe payment — ${stripePaymentIntentId} (${new Date().toISOString()})`,
      recordedById: recorderId,
      stripeSessionId: stripeSessionId ?? null,
      stripePaymentIntentId,
    },
  });

  await recalculateInvoiceStatus(invoiceId, invoice.businessId);

  return { success: true };
}

function sumPayments(payments: { amountPence: bigint | number; status?: string | null }[]): number {
  return payments
    .filter((p) => p.status !== "BOUNCED")
    .reduce((acc, p) => acc + Number(p.amountPence), 0);
}

async function recalculateInvoiceStatus(invoiceId: string, businessId: string): Promise<void> {
  const inv = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    include: { payments: true },
  });

  if (!inv) return;

  const grand = Number(inv.grandTotalPence ?? 0);
  const paid = sumPayments(inv.payments);

  let status: string = inv.status;
  let paidAt: Date | null = inv.paidAt ?? null;

  if (paid >= grand && grand > 0) {
    status = "PAID";
    paidAt = inv.paidAt ?? new Date();
  } else if (paid > 0) {
    status = "PARTIAL";
  }

  if (status !== inv.status || paidAt?.getTime() !== inv.paidAt?.getTime()) {
    await db.invoice.update({
      where: { id: invoiceId },
      data: {
        status: status as never,
        paidAt,
      },
    });
  }
}
