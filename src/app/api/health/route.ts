import { NextResponse } from "next/server";

import { APP_VERSION } from "@/lib/version";
import { runningBuildId } from "@/server/build-id";

// GET /api/health — unauthenticated liveness probe for the load
// balancer / deploy healthcheck. Returns 200 when the process is alive.  DB connectivity is
// intentionally NOT checked here — a cold Neon connection or a brief
// network blip would cause 503 and kill the deploy.  Use /api/v1/health
// for a deeper readiness check that pings the database.
//
// `buildId`/`version` describe the build the process booted from; the desktop
// launcher compares them with the bundle on disk and restarts a stale process
// after an in-place upgrade. Never authenticate or gate this endpoint.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { status: "ok", buildId: runningBuildId(), version: APP_VERSION },
    { headers: { "Cache-Control": "no-store" } },
  );
}
