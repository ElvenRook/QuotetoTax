import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { db } from "@/server/db";
import { parsePreferences, NOTIFICATION_TYPES, type NotificationType } from "@/server/notifications";
import { rateLimitHeaders } from "@/server/rate-limit";

const ALL_TYPES = Object.values(NOTIFICATION_TYPES);

const preferencesSchema = z.object({
  disabled: z.array(z.string()).default([]),
});

// GET /api/notifications/preferences — get current user's notification preferences
export async function GET() {
  try {
    const { session } = await requireOrg();
    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { notificationPreferences: true },
    });
    const prefs = parsePreferences(user?.notificationPreferences ?? "{}");
    return jsonOk({ disabled: prefs.disabled ?? [], allTypes: ALL_TYPES });
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/notifications/preferences — update current user's notification preferences
export async function PUT(req: NextRequest) {
  try {
    const { session } = await requireOrg();
    const _rl = rateLimitHeaders(`mut:put:${session.user.id}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const body = await readJson(req);
    const parsed = preferencesSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const disabled: string[] = parsed.data.disabled.filter((t): t is NotificationType =>
      ALL_TYPES.includes(t as NotificationType),
    );

    const prefs = JSON.stringify({ disabled });
    await db.user.update({
      where: { id: session.user.id },
      data: { notificationPreferences: prefs },
    });

    return jsonOk({ disabled });
  } catch (e) {
    return handleApiError(e);
  }
}
