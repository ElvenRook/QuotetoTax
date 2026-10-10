import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");

describe("local-only deploy config", () => {
  it("cloud deploy scaffolding stays removed (railway.toml, deploy-note.md, .github)", () => {
    expect(existsSync(path.join(root, "railway.toml"))).toBe(false);
    expect(existsSync(path.join(root, "deploy-note.md"))).toBe(false);
    expect(existsSync(path.join(root, ".github"))).toBe(false);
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
