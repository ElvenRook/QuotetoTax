import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import {
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
} from "@/server/notifications";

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
    const body = await readJson(req);
    if (body.all) {
      await markAllRead(session.user.id);
      return jsonOk({ ok: true });
    }
    if (Array.isArray(body.ids) && body.ids.length > 0) {
      for (const id of body.ids) {
        await markRead(session.user.id, id);
      }
      return jsonOk({ ok: true });
    }
    return jsonError("Provide { all: true } or { ids: [...] }", 400);
  } catch (e) {
    return handleApiError(e);
  }
}
