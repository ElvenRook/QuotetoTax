import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { db } from "@/server/db";
import { parsePreferences, NOTIFICATION_TYPES, type NotificationType } from "@/server/notifications";

const ALL_TYPES = Object.values(NOTIFICATION_TYPES);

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
    const body = await readJson(req);

    // Accept { disabled: string[] } — array of notification types to disable
    const disabled: string[] = Array.isArray(body.disabled)
      ? body.disabled.filter((t: unknown): t is NotificationType =>
          typeof t === "string" && ALL_TYPES.includes(t as NotificationType),
        )
      : [];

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
