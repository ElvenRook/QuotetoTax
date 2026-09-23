import { NextResponse } from "next/server";
import { db } from "@/server/db";

// GET /api/v1/health — deep readiness check that pings the database.
// Returns 200 when the process is alive AND Postgres answers a query;
// 503 {"status":"degraded","db":"down"} when the DB is unreachable.
//
// Intended audience: external uptime monitors (HetrixTools), NOT the
// Railway deploy healthcheck — a cold Neon connection or brief network
// blip during a deploy would 503 and kill the rollout. Deploy probes
// should keep using /api/health (process-liveness only).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ok", db: "up", timestamp: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { status: "degraded", db: "down", timestamp: new Date().toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
