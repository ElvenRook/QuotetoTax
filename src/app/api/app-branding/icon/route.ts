import { NextResponse } from "next/server";
import { getAppBrandingLogo } from "@/server/app-branding";

const FALLBACK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#1769aa"/><path d="M11 7h18a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3Z" fill="none" stroke="#fff" stroke-width="2"/><path d="m15 22 4 4 7-9" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>`;

// Branding lives in the DB and changes at runtime — never prerender this
// route (build-time exec would bake one response into the build output and
// breaks Docker builds, which have no database).
export const dynamic = "force-dynamic";

export async function GET() {
  const logo = await getAppBrandingLogo();
  if (!logo) {
    return new NextResponse(FALLBACK_ICON, {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=0, must-revalidate" },
    });
  }

  return new NextResponse(new Blob([logo.data as unknown as BlobPart], { type: logo.mimeType }), {
    headers: {
      "Content-Type": logo.mimeType,
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Content-Length": String(logo.sizeBytes),
      "X-Content-Type-Options": "nosniff",
    },
  });
}