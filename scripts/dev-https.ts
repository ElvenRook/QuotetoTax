import { createServer } from "node:http";
import { spawn, execSync } from "node:child_process";
import { networkInterfaces } from "node:os";
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const HTTP_PORT = 3000;
const HTTPS_PORT = 3001;
const CERT_DIR = join(import.meta.dirname, "..", "certificates");
const KEY_PATH = join(CERT_DIR, "localhost-key.pem");
const CERT_PATH = join(CERT_DIR, "localhost.pem");
const CNF_PATH = join(CERT_DIR, "openssl.cnf");

// ---------------------------------------------------------------------------
// LAN IP detection
// ---------------------------------------------------------------------------
function getLanIp(): string | null {
  for (const iface of Object.values(networkInterfaces())) {
    for (const info of iface ?? []) {
      if (info.family === "IPv4" && !info.internal) return info.address;
    }
  }
  return null;
}

const lanIp = getLanIp();

// ---------------------------------------------------------------------------
// Certificate generation — includes LAN IP so phones can connect
// ---------------------------------------------------------------------------
function findOpenSsl(): string | null {
  try {
    execSync("openssl version", { stdio: "pipe" });
    return "openssl";
  } catch { /* not in PATH */ }
  const gitPaths = [
    "C:\\Program Files\\Git\\usr\\bin\\openssl.exe",
    "C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe",
  ];
  for (const p of gitPaths) {
    if (existsSync(p)) return p;
  }
  return null;
}

function ensureCerts() {
  // Skip if certs exist and LAN IP hasn't changed (quick check)
  if (existsSync(KEY_PATH) && existsSync(CERT_PATH) && !lanIp) return;

  // Check if existing cert already covers the LAN IP
  if (existsSync(CERT_PATH) && lanIp) {
    try {
      const text = execSync(`openssl x509 -in "${CERT_PATH}" -noout -text`, { stdio: "pipe" }).toString();
      if (text.includes(lanIp)) return; // cert already covers this IP
    } catch { /* can't check, regenerate */ }
  }

  const openssl = findOpenSsl();
  if (!openssl) {
    console.log("⚠ openssl not found — using existing certs (mobile may not connect)");
    return;
  }

  if (!existsSync(CERT_DIR)) mkdirSync(CERT_DIR, { recursive: true });

  const sans = ["localhost", "127.0.0.1"];
  if (lanIp) sans.push(lanIp);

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
    console.log(`✓ Certs regenerated with SANs: ${sans.join(", ")}`);
  } catch (e) {
    console.log("⚠ Failed to regenerate certs:", (e as Error).message);
  } finally {
    try { unlinkSync(CNF_PATH); } catch { /* ignore */ }
  }
}

ensureCerts();

// ---------------------------------------------------------------------------
// HTTP → HTTPS redirect server
// ---------------------------------------------------------------------------
const redirectServer = createServer((req, res) => {
  const host = req.headers.host?.replace(/:\d+$/, "") || "localhost";
  res.writeHead(307, { Location: `https://${host}:${HTTPS_PORT}${req.url}` });
  res.end();
});

redirectServer.listen(HTTP_PORT, "0.0.0.0", () => {
  console.log(`→ HTTP redirect: http://localhost:${HTTP_PORT} → https://localhost:${HTTPS_PORT}`);
  if (lanIp) {
    console.log(`→ LAN access:   https://${lanIp}:${HTTPS_PORT}`);
  }
});

// ---------------------------------------------------------------------------
// Next.js HTTPS dev server
// ---------------------------------------------------------------------------
const next = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "0.0.0.0",
    "--port",
    String(HTTPS_PORT),
    "--experimental-https",
    "--experimental-https-key",
    KEY_PATH,
    "--experimental-https-cert",
    CERT_PATH,
  ],
  {
    stdio: "inherit",
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...(lanIp ? { NEXT_ALLOWED_DEV_ORIGINS: lanIp } : {}),
    },
  }
);

next.on("close", (code) => {
  redirectServer.close();
  process.exit(code ?? 0);
});

process.on("SIGINT", () => {
  next.kill("SIGINT");
  redirectServer.close();
  process.exit(0);
});
