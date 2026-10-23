import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");

describe("local-only deploy config", () => {
  it("cloud deploy scaffolding stays removed (railway.toml, deploy-note.md)", () => {
    expect(existsSync(path.join(root, "railway.toml"))).toBe(false);
    expect(existsSync(path.join(root, "deploy-note.md"))).toBe(false);
  });

  it(".github holds only quality-gate workflows — no deploy workflows", () => {
    const workflowsDir = path.join(root, ".github/workflows");
    if (!existsSync(workflowsDir)) return; // no workflows at all is also fine
    const files = readdirSync(workflowsDir).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
    // Quality gates + the HMRC content watcher are the only allowed
    // workflows. hmrc-watch.yml is schedule-only (contents: read,
    // issues: write) — it opens a tracking issue, never deploys.
    // strix.yml is the AI pentest gate (code-only scans; holds one
    // spendable LLM key, never app secrets, never a live target).
    // Anything else must be a deliberate decision.
    expect(files.sort()).toEqual(["ci.yml", "hmrc-watch.yml", "security.yml", "strix.yml"]);
    // The gates run lint/typecheck/test/build/audit/secrets only — never
    // deploy/push to a host. Match deploy *tooling* (commands/actions), not
    // the English word in comments.
    for (const file of files) {
      const content = readFileSync(path.join(workflowsDir, file), "utf-8");
      expect(content).not.toMatch(/railway|vercel|netlify|fly\.io|docker push|ghcr\.io|npm run deploy/i);
    }
  });

  it("prisma/schema.prisma declares directUrl = env(\"DATABASE_URL_DIRECT\")", () => {
    const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf-8");
    expect(schema).toMatch(/directUrl\s*=\s*env\("DATABASE_URL_DIRECT"\)/);
  });

  it(".env.example documents DATABASE_URL_DIRECT", () => {
    const example = readFileSync(path.join(root, ".env.example"), "utf-8");
    expect(example).toContain("DATABASE_URL_DIRECT");
  });
});
