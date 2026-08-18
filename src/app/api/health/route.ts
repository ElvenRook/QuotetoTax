import { NextResponse } from "next/server";
import { db } from "@/server/db";

// GET /api/health — unauthenticated liveness/readiness probe for uptime
// monitors and load balancers. Deliberately tiny: a failing DB ping returns
// 503 so monitors can page, but no tenant data or configuration is exposed.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "up" }, { headers });
  } catch {
    return NextResponse.json({ status: "error", db: "down" }, { status: 503, headers });
  }
}
