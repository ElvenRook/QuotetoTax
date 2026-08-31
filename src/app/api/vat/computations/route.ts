import { requireApiUser } from "@/server/session";
import { getVatHistory } from "@/server/vat";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/vat/computations — list past VAT computations
export async function GET() {
  try {
    const session = await requireApiUser();
    const computations = await getVatHistory(session.user.id);
    return jsonOk({ computations });
  } catch (e) {
    return handleApiError(e);
  }
}
