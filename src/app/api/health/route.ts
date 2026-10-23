import { NextResponse } from "next/server";

// GET /api/health — unauthenticated liveness probe for the load
// balancer / deploy healthcheck. Returns 200 when the process is alive.  DB connectivity is
// intentionally NOT checked here — a cold Neon connection or a brief
// network blip would cause 503 and kill the deploy.  Use /api/v1/health
// for a deeper readiness check that pings the database.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
