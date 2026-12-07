import fs from "node:fs";

/**
 * Pinned runtime download manifest.
 *
 * The installer never fetches "latest": every archive URL is pinned to a
 * specific version and verified against a SHA256 baked into the release.
 * `installer/runtime-manifest.json` is shipped inside the bundle so the
 * launcher can resolve the same pins at install time.
 */

export const SUPPORTED_TARGETS = ["win-x64", "darwin-x64", "darwin-arm64"];

const SHA256 = /^[a-f0-9]{64}$/;

export class ManifestError extends Error {}

function assertRuntime(name, runtime, target) {
  const spec = runtime?.targets?.[target];
  if (!spec) throw new ManifestError(`Runtime "${name}" has no target "${target}".`);
  if (typeof spec.url !== "string" || !spec.url.startsWith("https://")) {
    throw new ManifestError(`Runtime "${name}" (${target}) must use an https URL.`);
  }
  if (!SHA256.test(String(spec.sha256))) {
    throw new ManifestError(`Runtime "${name}" (${target}) has an invalid sha256.`);
  }
  if (!spec.rootDir) throw new ManifestError(`Runtime "${name}" (${target}) has no rootDir.`);
  return spec;
}

/** Validate the whole manifest; returns it unchanged. */
export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== "object") throw new ManifestError("Manifest must be an object.");
  if (manifest.schema !== 1) throw new ManifestError(`Unsupported manifest schema: ${manifest.schema}`);
  for (const name of ["node", "postgres"]) {
    if (!manifest[name]) throw new ManifestError(`Manifest is missing "${name}".`);
    for (const target of SUPPORTED_TARGETS) {
      // Postgres is optional per target (a runtime may be BYO on some hosts).
      if (manifest[name].targets?.[target]) assertRuntime(name, manifest[name], target);
    }
  }
  return manifest;
}

export function loadManifest(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (error) {
    throw new ManifestError(`Cannot read runtime manifest at ${file}: ${error.message}`);
  }
  try {
    return validateManifest(JSON.parse(raw));
  } catch (error) {
    if (error instanceof ManifestError) throw error;
    throw new ManifestError(`Invalid runtime manifest at ${file}: ${error.message}`);
  }
}

/** Map Node's platform/arch to a manifest target key. */
export function targetFor(platform = process.platform, arch = process.arch) {
  if (platform === "win32" && arch === "x64") return "win-x64";
  if (platform === "darwin" && arch === "x64") return "darwin-x64";
  if (platform === "darwin" && arch === "arm64") return "darwin-arm64";
  throw new ManifestError(
    `QuotetoTax installers support Windows x64 and macOS x64/arm64 (got ${platform}/${arch}).`,
  );
}

export function runtimeSpec(manifest, name, target) {
  return assertRuntime(name, manifest[name], target);
}

export function versionOf(manifest, name) {
  return manifest[name]?.version ?? "unknown";
}
