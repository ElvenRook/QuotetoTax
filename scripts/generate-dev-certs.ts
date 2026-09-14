/**
 * Generate self-signed TLS certificates for local dev.
 * Includes localhost + 127.0.0.1 + the machine's LAN IP (for mobile testing).
 *
 * Usage: npx tsx scripts/generate-dev-certs.ts
 *
 * Looks for openssl in PATH, then in Git for Windows locations.
 * Produces certificates/localhost.pem and certificates/localhost-key.pem.
 */

import { execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";

const CERT_DIR = join(import.meta.dirname ?? process.cwd(), "..", "certificates");
const KEY_PATH = join(CERT_DIR, "localhost-key.pem");
const CERT_PATH = join(CERT_DIR, "localhost.pem");
const CNF_PATH = join(CERT_DIR, "openssl.cnf");

function findOpenSsl(): string {
  // Try PATH first
  try {
    execSync("openssl version", { stdio: "pipe" });
    return "openssl";
  } catch { /* not in PATH */ }

  // Git for Windows bundles openssl
  const gitPaths = [
    "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
    "C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe",
  ];
  for (const p of gitPaths) {
    if (existsSync(p)) return p;
  }

  throw new Error(
    "openssl not found. Install Git for Windows (https://git-scm.com) " +
    "or add openssl to your PATH."
  );
}

function getLanIp(): string | null {
  for (const iface of Object.values(networkInterfaces())) {
    for (const info of iface ?? []) {
      if (info.family === "IPv4" && !info.internal) return info.address;
    }
  }
  return null;
}

function generate() {
  if (!existsSync(CERT_DIR)) mkdirSync(CERT_DIR, { recursive: true });

  const openssl = findOpenSsl();
  const lanIp = getLanIp();
  const sans = ["localhost", "127.0.0.1"];
  if (lanIp) sans.push(lanIp);

  console.log(`SANs: ${sans.join(", ")}`);

  const sanEntries = sans.map((s) =>
    s.match(/^\d+\.\d+\.\d+\.\d+$/) ? `IP:${s}` : `DNS:${s}`
  );

  const opensslCnf = [
    "[req]",
    "default_bits = 2048",
    "prompt = no",
    "default_md = sha256",
    "distinguished_name = dn",
    "x509_extensions = v3_ext",
    "[dn]",
    "CN = localhost",
    "[v3_ext]",
    `subjectAltName = ${sanEntries.join(",")}`,
  ].join("\n");

  writeFileSync(CNF_PATH, opensslCnf, "utf-8");

  try {
    execSync(
      `"${openssl}" req -x509 -newkey rsa:2048 -nodes -keyout "${KEY_PATH}" -out "${CERT_PATH}" -days 365 -config "${CNF_PATH}"`,
      { stdio: "pipe" },
    );
    console.log(`OK  ${KEY_PATH}`);
    console.log(`OK  ${CERT_PATH}`);
    if (lanIp) console.log(`\nMobile: https://${lanIp}:3001`);
  } finally {
    try { unlinkSync(CNF_PATH); } catch { /* ignore */ }
  }
}

generate();
