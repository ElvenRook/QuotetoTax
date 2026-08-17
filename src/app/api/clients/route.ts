import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { listClients, createClient } from "@/server/clients";
import { clientSchema } from "@/lib/validators";
import { intParam } from "@/lib/query";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// GET /api/clients?q=&take=&skip=
export async function GET(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? "";
    const take = intParam(url.searchParams.get("take"), 50);
    const skip = intParam(url.searchParams.get("skip"), 0);
    const result = await listClients(session.user.id, { q, take, skip });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/clients
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const limited = rateLimitHeaders(`create-client:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = clientSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the client details", 400, parsed.error.flatten().fieldErrors);
    }
    const client = await createClient(session.user.id, parsed.data);
    await writeAudit({
      action: "client.create",
      userId: session.user.id,
      metadata: { clientId: client.id },
      ip: getClientIp(req),
    });
    return jsonOk({ client }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}