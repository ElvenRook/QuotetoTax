/**
 * Generates the baked-in QT brand icon set from scripts/assets/qt-logo.png:
 *   public/icons/icon-{192,512}.png, public/icons/icon-maskable-512.png
 *   src/app/favicon.ico (16/32/48), src/app/apple-icon.png (180)
 * Rerun after brand changes: node scripts/generate-pwa-icons.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "scripts", "assets", "qt-logo.png");
const BG = "#1d4ed8";

mkdirSync(join(root, "public", "icons"), { recursive: true });
mkdirSync(join(root, "src", "app"), { recursive: true });

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  const dir = [];
  let offset = 6 + 16 * entries.length;
  for (const e of entries) {
    const de = Buffer.alloc(16);
    de.writeUInt8(e.size >= 256 ? 0 : e.size, 0);
    de.writeUInt8(e.size >= 256 ? 0 : e.size, 1);
    de.writeUInt16LE(1, 4);
    de.writeUInt16LE(32, 6);
    de.writeUInt32LE(e.png.length, 8);
    de.writeUInt32LE(offset, 12);
    dir.push(de);
    offset += e.png.length;
  }
  return Buffer.concat([header, ...dir, ...entries.map((e) => e.png)]);
}

const jobs = [
  [join(root, "public", "icons", "icon-192.png"), sharp(SRC).resize(192, 192, { fit: "fill" }).png()],
  [join(root, "public", "icons", "icon-512.png"), sharp(SRC).resize(512, 512, { fit: "fill" }).png()],
  // Maskable: full-bleed brand blue; QT letters sit inside the 80% safe zone.
  [
    join(root, "public", "icons", "icon-maskable-512.png"),
    sharp({ create: { width: 512, height: 512, channels: 4, background: BG } }).composite([
      { input: SRC, gravity: "centre" },
    ]).png(),
  ],
  // iOS: opaque (no alpha) so corners match the tile blue under the mask.
  [
    join(root, "src", "app", "apple-icon.png"),
    sharp(SRC).resize(180, 180, { fit: "fill" }).flatten({ background: BG }).png(),
  ],
];

for (const [out, pipeline] of jobs) {
  const buf = await pipeline.toBuffer();
  writeFileSync(out, buf);
  console.log("wrote", out.replace(root + "/", ""), buf.length, "bytes");
}

const icoEntries = [];
for (const size of [16, 32, 48]) {
  icoEntries.push({ size, png: await sharp(SRC).resize(size, size, { fit: "fill" }).png().toBuffer() });
}
const ico = buildIco(icoEntries);
writeFileSync(join(root, "src", "app", "favicon.ico"), ico);
console.log("wrote src/app/favicon.ico", ico.length, "bytes");
