import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DEFAULT_MODELS, PROVIDERS, SetupInputError, installManagedDatabase, loadOrCreateSecrets, normalisePort, startApp, validateSetupInput } from "../lib/install.mjs";
import { publicConfig } from "../lib/config.mjs";
import { findFreePort, waitForHealth } from "../lib/platform.mjs";

/**
 * First-run setup UI.
 *
 * Binds 127.0.0.1 only and requires a per-launch token (in the URL the launcher
 * opens), so a random web page cannot drive an install. No framework, no
 * dependencies - it runs before the app exists.
 */

const MAX_BODY = 64 * 1024;

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("Request body too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Request body must be JSON."));
      }
    });
    request.on("error", reject);
  });
}

function json(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}

export async function testAiConnection({ provider, apiKey, model }) {
  if (!provider || provider === "none") return { ok: true, message: "Offline mode - no key needed." };
  const key = String(apiKey ?? "").trim();
  if (!key) return { ok: false, message: "Enter an API key first." };
  const chosen = String(model ?? "").trim() || DEFAULT_MODELS[provider];
  const signal = AbortSignal.timeout(25_000);
  try {
    let response;
    if (provider === "anthropic") {
      response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: chosen,
          max_tokens: 8,
          messages: [{ role: "user", content: "Reply with the single word OK" }],
        }),
        signal,
      });
    } else {
      const base = provider === "openrouter" ? "https://openrouter.ai/api/v1" : "https://api.openai.com/v1";
      response = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: chosen,
          max_tokens: 8,
          messages: [{ role: "user", content: "Reply with the single word OK" }],
        }),
        signal,
      });
    }
    const body = await response.text();
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}: ${body.slice(0, 240)}` };
    }
    return { ok: true, message: `${provider} answered - the key and model work.` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

export function createSetupServer({ paths, manifest, target, existingConfig, onComplete = () => {} }) {
  const token = crypto.randomBytes(18).toString("hex");
  const template = fs.readFileSync(path.join(import.meta.dirname, "index.html"), "utf8");
  const page = template.replaceAll("{{TOKEN}}", token);

  const state = {
    status: "idle",
    error: null,
    logs: [],
    percent: null,
    result: null,
  };

  const log = (line) => {
    const text = String(line).replace(/\r/g, "").trimEnd();
    if (!text) return;
    for (const part of text.split("\n")) {
      state.logs.push(part);
    }
    if (state.logs.length > 400) state.logs.splice(0, state.logs.length - 400);
  };

  async function runInstall(input) {
    const { secret, password } = loadOrCreateSecrets(paths);
    log("Starting installation…");
    const installed = await installManagedDatabase({
      manifest,
      target,
      paths,
      input,
      secret,
      password,
      onLog: log,
      onProgress: ({ received, total }) => {
        state.percent = total > 0 ? Math.round((received / total) * 100) : Math.max(state.percent ?? 0, 1);
      },
    });
    log("Starting the app…");
    const app = await startApp({ paths, config: installed.config, onLog: log });
    await waitForHealth(Number(installed.config.PORT), { timeoutMs: 180_000 });
    state.percent = 100;
    state.status = "done";
    state.result = { url: installed.config.APP_URL, port: Number(installed.config.PORT), started: app.started };
    log(`Ready at ${installed.config.APP_URL}`);
    onComplete(state.result);
  }

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/") {
      const body = page;
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": Buffer.byteLength(body),
      });
      response.end(body);
      return;
    }

    if (!url.pathname.startsWith("/api/")) {
      json(response, 404, { ok: false, error: "Not found" });
      return;
    }
    if (url.searchParams.get("token") !== token) {
      json(response, 403, { ok: false, error: "Invalid setup token. Re-open the installer." });
      return;
    }

    try {
      if (request.method === "GET" && url.pathname === "/api/state") {
        json(response, 200, {
          ok: true,
          platform: process.platform,
          versions: {
            node: manifest.node?.version ?? null,
            postgres: manifest.postgres?.version ?? null,
          },
          existing: publicConfig(existingConfig),
          state,
        });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/progress") {
        json(response, 200, { ok: true, state });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/test-ai") {
        const body = await readBody(request);
        const result = await testAiConnection({
          provider: body.provider,
          apiKey: body.apiKey,
          model: body.model,
        });
        json(response, 200, { ok: true, result });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/install") {
        if (state.status === "running" || state.status === "done") {
          json(response, 409, { ok: false, error: "Installation is already in progress." });
          return;
        }
        const body = await readBody(request);
        const requested = body.port === 0 || body.port === "auto" ? 3000 : normalisePort(body.port);
        // Stay off a port another program already owns (docs promise this).
        body.port = await findFreePort(requested);
        if (!PROVIDERS.includes(body.ai?.provider ?? "none")) {
          throw new SetupInputError("Choose a valid AI provider.");
        }
        let input;
        try {
          input = validateSetupInput(body);
        } catch (error) {
          if (error instanceof SetupInputError) {
            json(response, 400, { ok: false, error: error.message });
            return;
          }
          throw error;
        }
        state.status = "running";
        state.logs = [];
        state.error = null;
        state.percent = null;
        json(response, 202, { ok: true });
        runInstall(input).catch((error) => {
          state.status = "error";
          state.error = error instanceof Error ? error.message : String(error);
          log(`ERROR: ${state.error}`);
        });
        return;
      }

      json(response, 404, { ok: false, error: "Not found" });
    } catch (error) {
      json(response, 500, { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  return {
    token,
    state,
    async listen(port) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server.address().port));
      });
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
