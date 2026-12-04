import "server-only";

// Barrel re-export — all consumers import from this path unchanged.
export {
  SHARE_LINK_TTL_DAYS,
  createShareLink,
  getOrCreateInvoiceShareLink,
  invoicePaymentTtlDays,
  getShareLink,
} from "./shares-core";
export type { CreateShareLinkInput } from "./shares-core";

export { getShare } from "./shares-render";
export type { ShareViewDto } from "./shares-render";

export { acceptQuote, signQuote, declineQuote } from "./shares-accept";
export type { AcceptQuoteInput, SignQuoteInput, DeclineQuoteInput } from "./shares-accept";
