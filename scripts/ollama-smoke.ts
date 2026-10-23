/**
 * Smoke test: the app's AI provider chain → Ollama Cloud.
 *
 * Sends one real chat request through src/server/ai/provider.ts (the same
 * code path the AI routes use) and prints the raw reply.
 *
 * Usage:
 *   npx tsx --conditions=react-server scripts/ollama-smoke.ts
 *
 * Requires OLLAMA_API_KEY in .env — never hardcoded, never printed.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// tsx doesn't auto-load .env files (same approach as scripts/dev-https.ts),
// using Next's @next/env precedence order — highest first, first key wins.
// The app code must be imported AFTER this runs: env.ts snapshots process.env
// at module load.
for (const fileName of [".env.development.local", ".env.local", ".env.development", ".env"]) {
  const envPath = join(process.cwd(), fileName);
  if (!existsSync(envPath)) continue;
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

async function main(): Promise<void> {
  const { chatCompletion, resetProviderState } = await import("../src/server/ai/provider");
  const { getProviderChain } = await import("../src/server/ai/providers");

  const chain = getProviderChain();
  if (chain.length === 0) {
    throw new Error("No AI provider configured — set OLLAMA_API_KEY in .env");
  }
  console.log(`provider chain: ${chain.map((p) => `${p.name} -> ${p.model}`).join(", ")}`);

  resetProviderState();
  const reply = await chatCompletion({
    messages: [{ role: "user", content: "Reply with exactly: OK" }],
  });
  console.log(reply);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
