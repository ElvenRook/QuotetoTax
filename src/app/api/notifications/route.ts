import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import {
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
} from "@/server/notifications";

const markReadSchema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(z.string().min(1)).min(1) }),
]);

// GET /api/notifications — list notifications + unread count
export async function GET(req: NextRequest) {
  try {
    const { session } = await requireOrg();
    const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") ?? 50), 100);
    const unreadOnly = req.nextUrl.searchParams.get("unread") === "1";
    const [items, unreadCount] = await Promise.all([
      listNotifications(session.user.id, { limit, unreadOnly }),
      getUnreadCount(session.user.id),
    ]);
    return jsonOk({ items, unreadCount });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/notifications — mark read (body: { ids?: string[] } for single/bulk, or { all: true })
export async function PATCH(req: NextRequest) {
  try {
    const { session } = await requireOrg();
    const _rl = rateLimitHeaders(`mut:patch:${session.user.id}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const body = await readJson(req);
    const parsed = markReadSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    if ("all" in parsed.data) {
      await markAllRead(session.user.id);
      return jsonOk({ ok: true });
    }
    for (const id of parsed.data.ids) {
      await markRead(session.user.id, id);
    }
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
