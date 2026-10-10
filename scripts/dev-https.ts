import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createServer as createHttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import httpProxy from "http-proxy";

// ---------------------------------------------------------------------------
// Load env files if present (tsx doesn't auto-load them).
//
// Next's @next/env never overwrites a key that is already in process.env, so
// whatever this preload sets wins over every .env* file Next would read later.
// Load in Next's own precedence order — highest first, first key wins — or a
// local override like APP_URL=http://localhost:3000 is silently shadowed by
// .env's production value and Google OAuth sends its callback to prod.
// ---------------------------------------------------------------------------
function loadEnvFile(fileName: string): void {
  const envPath = join(import.meta.dirname ?? process.cwd(), "..", fileName);
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

// Same order as @next/env's loadEnvConfig, highest precedence first.
for (const fileName of [".env.development.local", ".env.local", ".env.development", ".env"]) {
  loadEnvFile(fileName);
}

const PORT = 3000;
const HTTPS_PORT = 3001;
const DEV_HTTPS = process.env.DEV_HTTPS === "true";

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
// Next.js HTTP dev server
// ---------------------------------------------------------------------------
const next = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "0.0.0.0",
    "--port",
    String(PORT),
  ],
  {
    stdio: "inherit",
    cwd: process.cwd(),
    env: {
      ...process.env,
      NEXT_ALLOWED_DEV_ORIGINS: ["localhost", lanIp].filter(Boolean).join(","),
    },
  }
);

next.on("close", (code) => process.exit(code ?? 0));

process.on("SIGINT", () => {
  next.kill("SIGINT");
  process.exit(0);
});

// ---------------------------------------------------------------------------
// HTTPS reverse proxy (optional, enabled via DEV_HTTPS=true)
// ---------------------------------------------------------------------------
if (DEV_HTTPS) {
  const certDir = join(import.meta.dirname ?? process.cwd(), "..", "certificates");
  const keyPath = join(certDir, "localhost-key.pem");
  const certPath = join(certDir, "localhost.pem");

  if (!existsSync(keyPath) || !existsSync(certPath)) {
    console.error(
      `\n[dev-https] Missing TLS certificates.\n` +
      `Run: npx tsx scripts/generate-dev-certs.ts\n`
    );
    process.exit(1);
  }

  const options = {
    key: readFileSync(keyPath),
    cert: readFileSync(certPath),
  };

  const proxy = httpProxy.createProxyServer({ target: `http://localhost:${PORT}`, ws: true });

  proxy.on("proxyReq", (proxyReq) => {
    proxyReq.setHeader("Origin", `http://localhost:${PORT}`);
  });

  proxy.on("proxyReqWs", (proxyReq) => {
    proxyReq.setHeader("Origin", `http://localhost:${PORT}`);
  });

  proxy.on("error", (err, req, res) => {
    console.error("[dev-https] Proxy error:", err.message);
    if (res && "writeHead" in res && !res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain" });
    }
    if (res && "end" in res) {
      res.end("Bad Gateway");
    }
  });

  const server = createHttpsServer(options, (req, res) => {
    proxy.web(req, res);
  });

  server.on("upgrade", (req, socket, head) => {
    proxy.ws(req, socket, head);
  });

  server.listen(HTTPS_PORT, "0.0.0.0", () => {
    console.log(`\n[dev-https] HTTPS proxy listening on port ${HTTPS_PORT}`);
    console.log(`[dev-https] Desktop:  http://localhost:${PORT}`);
    if (lanIp) {
      console.log(`[dev-https] Mobile:   https://${lanIp}:${HTTPS_PORT}`);
    }
    console.log(`[dev-https] Trust the self-signed cert on mobile, then log in.\n`);
  });
}
