import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { emailStatus } from "@/server/email";
import { jsonOk, handleApiError } from "@/server/api-utils";

// GET /api/settings/email-status — which email provider this instance uses
export async function GET(_req: NextRequest) {
  try {
    await requireApiUser();
    return jsonOk({ status: emailStatus() });
  } catch (e) {
    return handleApiError(e);
  }
}