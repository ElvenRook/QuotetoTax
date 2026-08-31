import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getVatComputation } from "@/server/vat";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/vat/computations/[id] — get a single VAT computation
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const computation = await getVatComputation(session.user.id, id);
    return jsonOk({ computation });
  } catch (e) {
    return handleApiError(e);
  }
}
