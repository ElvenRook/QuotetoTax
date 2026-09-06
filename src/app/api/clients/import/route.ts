import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { importClients, clientEmailsForBusiness, listCustomFields, findOrCreateCustomField } from "@/server/clients";
import { requireBusinessId } from "@/server/business-id";
import {
  buildImportPreview,
  buildBlockPreview,
  guessLinesPerRecord,
  resolveMapping,
  validateClientRows,
  CsvImportError,
  MAX_LINES_PER_RECORD,
  type ImportPreview,
} from "@/lib/csv-clients";

const csvBody = z.object({
  mode: z.literal("csv"),
  csv: z.string(),
  // header → standard field name | "custom:<id>" | "new:<name>" (null/absent = ignore)
  mapping: z.record(z.string().max(200), z.string().max(200).nullable().optional()).optional(),
  confirm: z.boolean().optional(),
});

const blockBody = z.object({
  mode: z.literal("block"),
  text: z.string(),
  // null/absent → server guesses the layout
  linesPerRecord: z.number().int().min(1).max(MAX_LINES_PER_RECORD).nullable().optional(),
  // "Line N" → standard field name | "custom:<id>" | "new:<name>" (null/absent = ignore)
  mapping: z.record(z.string().max(200), z.string().max(200).nullable().optional()).optional(),
  confirm: z.boolean().optional(),
});

const bodySchema = z.discriminatedUnion("mode", [csvBody, blockBody]);

type ImportPreviewData = ImportPreview & { linesPerRecord?: number; partialLines?: number };

// POST /api/clients/import
// Dry run (no `confirm`): parse + validate, return a preview. Nothing is written.
// With `confirm: true`: re-parse (stateless), dedupe, bulk-create, return counts.
// `mode: "csv"` = delimited file (row 1 is the header); `mode: "block"` = scraped
// text with one field per line, `linesPerRecord` lines per client.
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const limited = rateLimitHeaders(`import-clients:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;

    const body = await readJson(req);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return jsonError("Please check the import file", 400);
    const { mapping, confirm } = parsed.data;

    let preview: ImportPreviewData;
    try {
      preview =
        parsed.data.mode === "block"
          ? buildBlockPreview(
              parsed.data.text,
              parsed.data.linesPerRecord ?? guessLinesPerRecord(parsed.data.text),
            )
          : buildImportPreview(parsed.data.csv);
    } catch (e) {
      if (e instanceof CsvImportError) return jsonError(e.message, 400);
      throw e;
    }
    const isBlock = parsed.data.mode === "block";

    const customFields = await listCustomFields(session.user.id);

    // Explicit mapping (user-adjusted) wins; otherwise the auto-detected one.
    const resolved = resolveMapping(preview.mapping, mapping, customFields);

    const { validRows, errors } = validateClientRows(preview.dataRows, resolved, isBlock ? 1 : 2);

    if (confirm) {
      if (validRows.length === 0) return jsonError("No valid rows to import", 400);
      // Create any "new:" custom fields the user chose, then remap row values.
      const newNames = new Set<string>();
      for (const r of validRows) {
        for (const key of Object.keys(r.customValues ?? {})) {
          if (key.startsWith("new:")) newNames.add(key.slice(4));
        }
      }
      const created = new Map<string, string>();
      for (const name of newNames) {
        const field = await findOrCreateCustomField(session.user.id, name, "TEXT");
        created.set(`new:${name}`, field.id);
      }
      const rows = validRows.map((r) => {
        const customValues = r.customValues
          ? Object.fromEntries(Object.entries(r.customValues).map(([k, v]) => [created.get(k) ?? k, v]))
          : undefined;
        return customValues && Object.keys(customValues).length > 0 ? { ...r, customValues } : r;
      });
      const existingEmails = await clientEmailsForBusiness(session.user.id);
      const result = await importClients(session.user.id, rows, existingEmails);
      const businessId = await requireBusinessId(session.user.id);
      await writeAudit({
        action: "client.import",
        userId: session.user.id,
        businessId,
        metadata: { ...result, createdFields: created.size, mode: isBlock ? "block" : "csv" },
        ip: getClientIp(req),
      });
      return jsonOk({ done: true, ...result, validCount: validRows.length });
    }

    const existingEmails = await clientEmailsForBusiness(session.user.id);
    const existingDuplicates = validRows.filter((r) => {
      const key = r.email?.trim().toLowerCase();
      return key && existingEmails.has(key);
    }).length;

    return jsonOk({
      preview: true,
      headers: preview.headers,
      mapping: resolved,
      customFields: customFields.map((f) => ({ id: f.id, name: f.name, type: f.type })),
      totalRows: preview.dataRows.length,
      sampleRows: preview.dataRows.slice(0, 5),
      validCount: validRows.length,
      existingDuplicates,
      errors: errors.slice(0, 100),
      errorCount: errors.length,
      linesPerRecord: preview.linesPerRecord,
      partialLines: preview.partialLines ?? 0,
    });
  } catch (e) {
    return handleApiError(e);
  }
}