// Incident webhook listener — receives monitoring alerts, records them, and
// pages the ops Telegram chat. Runs on the CONTROL BOX only (never on the
// production server). Binds to 127.0.0.1; expose via Tailscale/VPN only.
//
// Usage: node ops/listener/incident-hook.mjs
//   POST /hook   JSON body + x-incident-secret header (must match ops/.env)
//   GET  /healthz  liveness for the listener itself
//
// Deliberately dumb: no agent spawn here (that is a human/timer step). It
// records the event and pages; the incident-responder agent is run with the
// event JSON as its prompt when you want a diagnosis.
import { createServer } from "node:http";
import { appendFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENV_PATH = join(ROOT, "ops", ".env");
const EVENT_LOG = join(ROOT, "ops", "logs", "incident-events.jsonl");
const PORT = Number(process.env.OPS_INCIDENT_PORT || 9876);

function loadEnv() {
  if (!existsSync(ENV_PATH)) return {};
  const out = {};
  for (const line of readFileSync(ENV_PATH, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const env = loadEnv();
const SECRET = env.INCIDENT_WEBHOOK_SECRET || "";
const MAX_BODY = 64 * 1024;

// naive dedupe: same fingerprint within 5 min is dropped
const recent = new Map();
const DEDUPE_MS = 5 * 60 * 1000;

function page(text, severity) {
  return new Promise((resolve) => {
    execFile(
      "bash",
      [join(ROOT, "ops", "bin", "notify-telegram.sh"), text, severity || "p1"],
      { cwd: ROOT },
      () => resolve(),
    );
  });
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/healthz") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end('{"status":"ok"}');
    return;
  }
  if (req.method !== "POST" || req.url !== "/hook") {
    res.writeHead(404).end();
    return;
  }
  if (SECRET && req.headers["x-incident-secret"] !== SECRET) {
    res.writeHead(401).end();
    return;
  }

  let body = "";
  req.on("data", (c) => {
    body += c;
    if (body.length > MAX_BODY) req.destroy();
  });
  req.on("end", async () => {
    let event;
    try {
      event = JSON.parse(body);
    } catch {
      res.writeHead(400).end('{"error":"invalid json"}');
      return;
    }
    const record = { receivedAt: new Date().toISOString(), event };
    const fp = JSON.stringify(event).slice(0, 400);
    const now = Date.now();
    for (const [k, t] of recent) if (now - t > DEDUPE_MS) recent.delete(k);
    if (recent.has(fp)) {
      res.writeHead(200).end('{"ok":true,"deduped":true}');
      return;
    }
    recent.set(fp, now);

    mkdirSync(join(ROOT, "ops", "logs"), { recursive: true });
    appendFileSync(EVENT_LOG, JSON.stringify(record) + "\n");

    const summary =
      typeof event?.data?.title === "string"
        ? event.data.title.slice(0, 200)
        : typeof event?.title === "string"
          ? event.title.slice(0, 200)
          : "monitoring event received";
    await page(`incident webhook: ${summary}\nRun ops-incident-responder for diagnosis.`, "p1");

    res.writeHead(200).end('{"ok":true}');
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`incident-hook listening on http://127.0.0.1:${PORT}/hook`);
});
