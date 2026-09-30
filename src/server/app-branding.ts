import "server-only";

import { env } from "@/lib/env";
import { db } from "@/server/db";

const GLOBAL_BRANDING_ID = "global";

export function isAppBrandingAdmin(userId: string): boolean {
  return env.appBrandingAdminUserIds.includes(userId);
}

export async function getAppBrandingLogo() {
  const branding = await db.appBranding.findUnique({
    where: { id: GLOBAL_BRANDING_ID },
    select: { logoData: true, logoMimeType: true, logoSizeBytes: true },
  });
  if (!branding?.logoData || !branding.logoMimeType) return null;

  return {
    data: Buffer.from(branding.logoData),
    mimeType: branding.logoMimeType,
    sizeBytes: branding.logoSizeBytes ?? branding.logoData.byteLength,
  };
}

export async function setAppBrandingLogo(
  userId: string,
  data: Buffer,
  mimeType: string,
  sizeBytes: number,
): Promise<void> {
  const logoData = new Uint8Array(data);
  await db.appBranding.upsert({
    where: { id: GLOBAL_BRANDING_ID },
    update: { logoData, logoMimeType: mimeType, logoSizeBytes: sizeBytes, updatedBy: userId },
    create: {
      id: GLOBAL_BRANDING_ID,
      logoData,
      logoMimeType: mimeType,
      logoSizeBytes: sizeBytes,
      updatedBy: userId,
    },
  });
}

export async function clearAppBrandingLogo(userId: string): Promise<void> {
  await db.appBranding.upsert({
    where: { id: GLOBAL_BRANDING_ID },
    update: { logoData: null, logoMimeType: null, logoSizeBytes: null, updatedBy: userId },
    create: { id: GLOBAL_BRANDING_ID, updatedBy: userId },
  });
}