import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");

describe("D-02 deploy config", () => {
  it("railway.toml blocks boot on failed migrate deploy (&&, not ;)", () => {
    const toml = readFileSync(path.join(root, "railway.toml"), "utf-8");
    expect(toml).toContain("migrate deploy &&");
    expect(toml).not.toMatch(/migrate deploy;/);
  });

  it("railway.toml derives DATABASE_URL_DIRECT from the pooled URL as a fallback", () => {
    const toml = readFileSync(path.join(root, "railway.toml"), "utf-8");
    expect(toml).toContain("DATABASE_URL_DIRECT");
    expect(toml).toContain("-pooler");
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
