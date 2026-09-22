import { addClient, startHeartbeat } from "@/server/broadcast";
import { auth } from "@/server/auth";
import { headers } from "next/headers";
import { db } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Start the heartbeat once per server instance (module-level singleton).
startHeartbeat();

/**
 * GET /api/events — Server-Sent Events stream for real-time cross-device sync.
 *
 * Uses lightweight auth (session + business lookup) instead of the full
 * requireOrg() which does 5+ DB queries per connection — overkill for SSE
 * and can cause timeouts on slow/mobile networks.
 */
export async function GET() {
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  if (!session?.user) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Lightweight guard (this route skips requireOrg) — unverified users must
  // not open the realtime stream either. `=== false` only: missing values pass.
  if (session.user.emailVerified === false) {
    return new Response("Email not verified", { status: 403 });
  }

  // Find the user's business — single query instead of requireOrg's 5+
  const business = await db.business.findFirst({
    where: { ownerId: session.user.id, deletedAt: null },
    select: { id: true },
  });
  if (!business) {
    return new Response("No business found", { status: 404 });
  }

  const businessId = business.id;
  const enc = new TextEncoder();

   
  console.log(`[sse] new connection for business ${businessId} (user ${session.user.id})`);

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: "connected" })}\n\n`));
      addClient(businessId, controller);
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
