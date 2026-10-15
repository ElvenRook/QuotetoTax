/**
 * Generates public/icons PWA PNGs (192, 512, maskable 512) from the app
 * fallback-logo glyph. Rerun after brand changes: node scripts/generate-pwa-icons.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "icons");
mkdirSync(outDir, { recursive: true });

const BG = "#1769aa";

/** App fallback-logo glyph, rendered into a coloured square. */
function iconSvg(size, padRatio) {
  const pad = Math.round(size * padRatio);
  const inner = size - pad * 2;
  const s = inner / 40; // glyph viewBox is 40x40
  const glyph = `
    <rect x="${pad}" y="${pad}" width="${inner}" height="${inner}" rx="${Math.round(inner * 0.22)}" fill="${BG}"/>
    <g transform="translate(${pad} ${pad}) scale(${s})" fill="none" stroke="#fff" stroke-width="2">
      <path d="M11 7h18a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3Z"/>
      <path d="m15 22 4 4 7-9" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`;
  const bg = padRatio > 0 ? `<rect width="${size}" height="${size}" fill="${BG}"/>` : "";
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg}${glyph}</svg>`,
  );
}

const jobs = [
  ["icon-192.png", iconSvg(192, 0)],
  ["icon-512.png", iconSvg(512, 0)],
  // Maskable: glyph inside the ~80% safe zone (10% padding each side).
  ["icon-maskable-512.png", iconSvg(512, 0.1)],
];

for (const [name, svg] of jobs) {
  const buf = await sharp(svg).png().toBuffer();
  writeFileSync(join(outDir, name), buf);
  console.log("wrote", name, buf.length, "bytes");
}
