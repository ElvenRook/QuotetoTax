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
    // Quality gates + the HMRC content watcher + artifact releases are the
    // only allowed workflows. hmrc-watch.yml is schedule-only (contents: read,
    // issues: write) — it opens a tracking issue, never deploys.
    // strix.yml is the AI pentest gate (code-only scans; holds one
    // spendable LLM key, never app secrets, never a live target).
    // release.yml only builds desktop installers on v* tags and attaches them
    // to a GitHub Release (contents: write, no host deploy, no app secrets
    // beyond optional, unset-by-default signing credentials).
    // Anything else must be a deliberate decision.
    expect(files.sort()).toEqual(["ci.yml", "hmrc-watch.yml", "release.yml", "security.yml", "strix.yml"]);
    // The gates run lint/typecheck/test/build/audit/secrets only — never
    // deploy/push to a host. Match deploy *tooling* (commands/actions), not
    // the English word in comments.
    for (const file of files) {
      const content = readFileSync(path.join(workflowsDir, file), "utf-8");
      expect(content).not.toMatch(/railway|vercel|netlify|fly\.io|docker push|ghcr\.io|npm run deploy/i);
    }
  });

  it("Prisma 7: connection URL lives in prisma.config.ts, not schema.prisma", () => {
    const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf-8");
    // v7 rejects `url`/`directUrl` in schema files with P1012 — `prisma
    // generate` fails outright, so neither may appear (D-02 directUrl was
    // removed platform-wide; the single URL comes from env DATABASE_URL).
    expect(schema).not.toMatch(/\burl\s*=\s*env\(/);
    expect(schema).not.toMatch(/directUrl/);
    const config = readFileSync(path.join(root, "prisma.config.ts"), "utf-8");
    expect(config).toMatch(/env\("DATABASE_URL"\)/);
  });

  it(".env.example documents DATABASE_URL_DIRECT", () => {
    const example = readFileSync(path.join(root, ".env.example"), "utf-8");
    expect(example).toContain("DATABASE_URL_DIRECT");
  });

  it("paused-until-deploy state stays remembered (runbook §6 + deploy:reenable script)", () => {
    // The ops-fleet pause (STOPPED marker, gitignored) and the strix.yml
    // disable (GitHub API state only) are both invisible in a fresh clone.
    // This test is the CI-side tripwire: if the runbook section or the
    // one-shot re-enable script disappears, the deploy-time memory is gone.
    const runbook = readFileSync(path.join(root, "docs/production-runbook.md"), "utf-8");
    expect(runbook).toMatch(/^## 6\. Paused until deploy — re-enable checklist$/m);
    expect(runbook).toContain("npm run deploy:reenable");
    expect(runbook).toContain("gh workflow enable strix.yml");

    expect(existsSync(path.join(root, "scripts/deploy-reenable.ts"))).toBe(true);
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf-8")) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.["deploy:reenable"]).toBe("tsx scripts/deploy-reenable.ts");
  });
});
