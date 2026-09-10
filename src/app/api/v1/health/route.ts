import { NextResponse } from "next/server";

/** GET /api/v1/health — unauthenticated health check */
export function GET() {
  return NextResponse.json({
    status: "ok",
    version: "v1",
    timestamp: new Date().toISOString(),
  });
}
