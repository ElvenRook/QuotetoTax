import { addClient, startHeartbeat } from "@/server/broadcast";
import { headers } from "next/headers";
import { db } from "@/server/db";
import { getSession, sessionHasMfa } from "@/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Start the heartbeat once per server instance (module-level singleton).
startHeartbeat();

/**
 * GET /api/events — Server-Sent Events stream for real-time cross-device sync.
 *
 * Uses lightweight auth (session + business lookup) instead of the full
 * requireOrg() which does 5+ DB queries per connection — overkill for SSE
 * and can cause timeouts on slow/mobile networks. The same checks are re-run
 * on every heartbeat via the per-connection validator (R-10) so a revoked
 * session, email-verification failure, 2FA requirement, or lost business
 * ownership closes the stream.
 */
export async function GET() {
  const h = await headers();
  const cookie = h.get("cookie");
  const ua = h.get("user-agent");
  // Central gate: idle timeout + activity touch (opening the stream is
  // user activity). auth.api.getSession would bypass both.
  const session = await getSession({ headers: h });
  if (!session?.user) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Lightweight guard (this route skips requireOrg) — unverified users must
  // not open the realtime stream either. `=== false` only: missing values pass.
  if (session.user.emailVerified === false) {
    return new Response("Email not verified", { status: 403 });
  }
  // Mandatory MFA: a session that has not proven a second factor must not
  // open the realtime stream (the per-beat validator re-checks the same flag).
  if (!sessionHasMfa(session)) {
    return new Response("Two-factor authentication required", { status: 403 });
  }

  // Find the user's business — single query instead of requireOrg's 5+
  // (orderBy createdAt asc: deterministic when a user owns multiple rows)
  const business = await db.business.findFirst({
    where: { ownerId: session.user.id, deletedAt: null },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (!business) {
    return new Response("No business found", { status: 404 });
  }

  const businessId = business.id;
  const enc = new TextEncoder();

  // Revalidation closure — run by the broadcast heartbeat every 30s. Uses the
  // cookie captured at connect time (headers() is unavailable inside the
  // stored stream callback).
  // pg_stat_statements: this closure produced 221k+ Business lookups in 3 days.
  // Session/email/2FA are still checked every beat (revocation closes the
  // stream immediately); business ownership — which changes rarely —
  // re-checked every 5th beat (≤2.5 min stale window).
  // touch:false — heartbeat revalidation is not user activity, so an open but
  // untouched tab still hits the idle timeout and the stream closes.
  let validateBeat = 0;
  const validate = async (): Promise<boolean> => {
    try {
      const vh = new Headers();
      if (cookie) vh.set("cookie", cookie);
      if (ua) vh.set("user-agent", ua);
      const s = await getSession({ headers: vh, touch: false });
      if (!s?.user) return false;
      if (s.user.emailVerified === false) return false;
      if (!sessionHasMfa(s)) return false;
      if (validateBeat++ % 5 !== 0) return true;
      const biz = await db.business.findFirst({
        where: { ownerId: s.user.id, deletedAt: null },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });
      return biz?.id === businessId;
    } catch {
      return false;
    }
  };

  console.log(`[sse] new connection for business ${businessId} (user ${session.user.id})`);

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: "connected" })}\n\n`));
      addClient(businessId, controller, validate);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
      "X-Accel-Buffering": "no",
    },
  });
}
