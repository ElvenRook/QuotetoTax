import type { LineItemCategory } from "@prisma/client";
import type { SpecAttribute } from "@/lib/spec";

/** Common fields shared by all draft line item types. */
export interface BaseDraftLine {
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
}

/** Draft line for invoices and credit notes. */
export interface InvoiceDraftLine extends BaseDraftLine {
  id?: string;
  isAiSuggested?: boolean;
  isConfirmed?: boolean;
  jobCostEntryId?: string | null;
}

/** Draft line for recurring invoices (quotation-style with category/markup/attributes). */
export interface RecurringDraftLine {
  category: LineItemCategory;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  markupBp: number | null;
  vatRateBp: number;
  attributes: SpecAttribute[];
}
