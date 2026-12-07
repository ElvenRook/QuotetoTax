import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { run } from "./process.mjs";
import { runtimeSpec } from "./runtime-manifest.mjs";

/**
 * Runtime download + verification + extraction.
 *
 * Archives come only from the pinned HTTPS URL in the manifest and are checked
 * against the pinned SHA256 before they are extracted. Verified archives are
 * cached in `installer/.cache` at build time and in the user's data directory
 * at install time, so a repair/reinstall does not download again.
 */

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(file);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export async function downloadFile(url, destination, { expectedSha256, onProgress, fetchImpl = fetch } = {}) {
  if (fs.existsSync(destination)) {
    if (!expectedSha256 || (await sha256File(destination)) === expectedSha256) return destination;
    fs.rmSync(destination, { force: true });
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const partial = `${destination}.part`;

  const response = await fetchImpl(url, {
    redirect: "follow",
    headers: { "User-Agent": "QuotetoTax-Installer" },
  });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (HTTP ${response.status}) for ${url}`);
  }

  const total = Number(response.headers.get("content-length") ?? 0);
  let received = 0;
  const hash = crypto.createHash("sha256");
  const output = fs.createWriteStream(partial);
  try {
    for await (const chunk of response.body) {
      const buffer = Buffer.from(chunk);
      hash.update(buffer);
      received += buffer.length;
      if (!output.write(buffer)) {
        await new Promise((resolve) => output.once("drain", resolve));
      }
      onProgress?.({ received, total });
    }
    await new Promise((resolve, reject) => output.end((error) => (error ? reject(error) : resolve())));
  } catch (error) {
    output.destroy();
    fs.rmSync(partial, { force: true });
    throw error;
  }

  const actual = hash.digest("hex");
  if (expectedSha256 && actual !== expectedSha256) {
    fs.rmSync(partial, { force: true });
    throw new Error(
      `Checksum mismatch for ${path.basename(destination)} (expected ${expectedSha256}, got ${actual}). ` +
        "The download was rejected; nothing was installed.",
    );
  }
  fs.renameSync(partial, destination);
  return destination;
}

/** Extract with the OS tools every supported system already has. */
export async function extractArchive(archive, destination, { format = "auto" } = {}) {
  fs.mkdirSync(destination, { recursive: true });
  const isZip = format === "zip" || archive.toLowerCase().endsWith(".zip");
  if (process.platform === "win32") {
    // Windows 10 1803+ ships bsdtar, which reads both zip and tar.gz.
    await run("tar.exe", ["-xf", archive, "-C", destination]);
    return;
  }
  if (isZip) {
    await run("unzip", ["-q", "-o", archive, "-d", destination]);
    return;
  }
  await run("tar", ["-xzf", archive, "-C", destination]);
}

/**
 * Ensure a pinned runtime is present at `destination`.
 *
 * Existing installs are detected by a marker file holding the version+hash;
 * a changed pin re-extracts rather than silently running stale binaries.
 */
export async function ensureRuntime({
  manifest,
  name,
  target,
  destination,
  cacheDir,
  onProgress,
  onLog = () => {},
}) {
  const spec = runtimeSpec(manifest, name, target);
  const marker = path.join(destination, ".qtt-runtime.json");
  if (fs.existsSync(marker)) {
    try {
      const current = JSON.parse(fs.readFileSync(marker, "utf8"));
      if (current.sha256 === spec.sha256) return destination;
    } catch {
      // Corrupt marker - reinstall below.
    }
  }

  const archiveName = path.basename(new URL(spec.url).pathname);
  const archive = path.join(cacheDir, archiveName);
  onLog(`Fetching ${name} ${manifest[name].version ?? ""} (${target})…`);
  await downloadFile(spec.url, archive, { expectedSha256: spec.sha256, onProgress });

  onLog(`Extracting ${archiveName}…`);
  const temp = `${destination}.extracting-${process.pid}`;
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  fs.rmSync(destination, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  await extractArchive(archive, temp, { format: spec.archive });

  const root = path.join(temp, spec.rootDir);
  fs.mkdirSync(destination, { recursive: true });
  const source = fs.existsSync(root) ? root : temp;
  for (const entry of fs.readdirSync(source)) {
    fs.renameSync(path.join(source, entry), path.join(destination, entry));
  }
  fs.rmSync(temp, { recursive: true, force: true });
  fs.writeFileSync(
    marker,
    `${JSON.stringify({ name, version: manifest[name].version ?? null, sha256: spec.sha256, target }, null, 2)}\n`,
  );
  return destination;
}
