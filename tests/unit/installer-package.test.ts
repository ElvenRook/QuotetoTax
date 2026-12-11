import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Installer packaging contract.
 *
 * These modules are plain ESM (no TypeScript) because they run on the bundled
 * Node runtime before the app is installed. Dynamic imports keep tsc from
 * requiring declaration files while still exercising the real code.
 */
const root = process.cwd();
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- installer modules are untyped ESM that runs before the TS app
const load = (relative: string): Promise<any> => import(path.join(root, relative));

const installMod = await load("installer/lib/install.mjs");
const configMod = await load("installer/lib/config.mjs");
const manifestMod = await load("installer/lib/runtime-manifest.mjs");
const migrateMod = await load("installer/app-migrate.mjs");
const passwordMod = await load("installer/lib/password.mjs");
const postgresMod = await load("installer/lib/postgres.mjs");

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("runtime manifest", () => {
  const manifestFile = path.join(root, "installer", "runtime-manifest.json");
  const manifest = manifestMod.loadManifest(manifestFile);

  it("pins every supported target over https with a sha256", () => {
    for (const target of manifestMod.SUPPORTED_TARGETS) {
      for (const name of ["node", "postgres"]) {
        const spec = manifest[name].targets[target];
        expect(spec.url).toMatch(/^https:\/\//);
        expect(spec.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(spec.rootDir.length).toBeGreaterThan(0);
      }
    }
  });

  it("maps Node platforms to target keys", () => {
    expect(manifestMod.targetFor("win32", "x64")).toBe("win-x64");
    expect(manifestMod.targetFor("darwin", "arm64")).toBe("darwin-arm64");
    expect(manifestMod.targetFor("darwin", "x64")).toBe("darwin-x64");
    expect(() => manifestMod.targetFor("linux", "x64")).toThrow(/Windows x64 and macOS/);
  });

  it("rejects insecure or unpinned manifests", () => {
    const base = JSON.parse(JSON.stringify(manifest));
    base.node.targets["win-x64"].url = "http://example.com/node.zip";
    expect(() => manifestMod.validateManifest(base)).toThrow(/https/);

    const bad = JSON.parse(JSON.stringify(manifest));
    bad.node.targets["win-x64"].sha256 = "not-a-hash";
    expect(() => manifestMod.validateManifest(bad)).toThrow(/sha256/);
  });
});

describe("setup input", () => {
  it("defaults to a managed database on port 3000", () => {
    expect(installMod.validateSetupInput({})).toEqual({
      port: 3000,
      database: { mode: "managed", url: "" },
      ai: { provider: "none", apiKey: "", model: "" },
    });
  });

  it("validates external database URLs", () => {
    expect(
      installMod.validateSetupInput({
        database: { mode: "url", url: "postgresql://u:p@db:5432/qtt" },
      }).database.mode,
    ).toBe("url");
    expect(() =>
      installMod.validateSetupInput({ database: { mode: "url", url: "mysql://nope" } }),
    ).toThrow(/postgres/);
    expect(() =>
      installMod.validateSetupInput({ database: { mode: "url", url: "postgresql://bad host" } }),
    ).toThrow(/not valid/);
  });

  it("rejects impossible ports and unknown providers", () => {
    expect(() => installMod.validateSetupInput({ port: 70000 })).toThrow(/Port/);
    expect(() => installMod.validateSetupInput({ ai: { provider: "gemini" } })).toThrow(/provider/);
  });
});

describe("AI provider mapping", () => {
  it("maps each provider to the env the app already understands", () => {
    expect(installMod.aiEnv({ provider: "none" })).toEqual({});
    expect(
      installMod.aiEnv({ provider: "openai", apiKey: "sk-openai-123" }),
    ).toEqual({
      OPENAI_API_KEY: "sk-openai-123",
      OPENAI_BASE_URL: "https://api.openai.com/v1",
      AI_MODEL: "gpt-4o-mini",
    });
    expect(
      installMod.aiEnv({ provider: "openrouter", apiKey: "sk-or-123456" }),
    ).toEqual({
      OPENAI_API_KEY: "sk-or-123456",
      OPENAI_BASE_URL: "https://openrouter.ai/api/v1",
      AI_MODEL: "openai/gpt-4o-mini",
    });
    expect(
      installMod.aiEnv({ provider: "anthropic", apiKey: "sk-ant-123456", model: "claude-sonnet-4" }),
    ).toEqual({
      ANTHROPIC_API_KEY: "sk-ant-123456",
      ANTHROPIC_BASE_URL: "https://api.anthropic.com",
      ANTHROPIC_MODEL: "claude-sonnet-4",
    });
  });

  it("requires a plausible key for a chosen provider", () => {
    expect(() => installMod.aiEnv({ provider: "openai", apiKey: "" })).toThrow(/API key/);
    expect(() => installMod.aiEnv({ provider: "anthropic", apiKey: "short" })).toThrow(/too short/);
  });
});

describe("config generation", () => {
  it("builds a managed config with an encoded database URL", () => {
    const url = installMod.databaseUrl({ password: "p@ss word/1", port: 55432 });
    expect(url).toBe("postgresql://quotetotax:p%40ss%20word%2F1@127.0.0.1:55432/quotetotax");

    const config = installMod.buildConfig({
      appPort: 3000,
      databaseMode: "managed",
      databaseUrlValue: url,
      secret: "secret-value",
      storageDir: "C:\\Data\\attachments",
      managed: { port: 55432, dataDir: "C:\\Data\\pgdata", password: "p@ss word/1" },
      ai: { provider: "openrouter", apiKey: "sk-or-123456", model: "" },
    });

    expect(config.APP_URL).toBe("http://localhost:3000");
    expect(config.PORT).toBe("3000");
    expect(config.DATABASE_URL).toBe(url);
    expect(config.QTT_DB_MODE).toBe("managed");
    expect(config.QTT_PG_PORT).toBe("55432");
    expect(config.AI_PROVIDER).toBe("openrouter");
    expect(config.OPENAI_BASE_URL).toBe("https://openrouter.ai/api/v1");
    expect(config.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("never exposes secrets through the setup state helper", () => {
    const publicState = configMod.publicConfig({
      APP_URL: "http://localhost:3000",
      PORT: "3000",
      QTT_DB_MODE: "managed",
      AI_PROVIDER: "none",
      STORAGE_DIR: "/data/attachments",
      DATABASE_URL: "postgresql://user:secret@localhost/db",
      BETTER_AUTH_SECRET: "super-secret",
      QTT_PG_PASSWORD: "pg-secret",
    });
    const serialised = JSON.stringify(publicState);
    expect(serialised).not.toContain("super-secret");
    expect(serialised).not.toContain("pg-secret");
    expect(serialised).not.toContain("postgresql://");
  });
});

describe("env file round-trip", () => {
  it("preserves Windows paths, spaces and quoted values", () => {
    const values = {
      BETTER_AUTH_SECRET: "abc123",
      STORAGE_DIR: "C:\\Users\\A B\\AppData\\Local\\QuotetoTax\\attachments",
      APP_URL: "http://localhost:3000",
      NOTE: 'has "quotes" and # hash',
    };
    const text = configMod.formatEnvFile(values);
    expect(configMod.parseEnvFile(text)).toEqual(values);
  });

  it("writes a config file with a 0600 mode on POSIX", () => {
    const dir = tempDir("qtt-env-");
    const file = path.join(dir, "config.env");
    configMod.writeEnvFile(file, { BETTER_AUTH_SECRET: "x".repeat(32), AI_PROVIDER: "none" });
    expect(configMod.parseEnvFile(fs.readFileSync(file, "utf8")).AI_PROVIDER).toBe("none");
    if (process.platform !== "win32") {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it("redacts secret-looking keys for logs", () => {
    const redacted = configMod.redactEnv({
      BETTER_AUTH_SECRET: "abcdefghijklmnop",
      ANTHROPIC_API_KEY: "sk-ant-1234567890",
      APP_URL: "http://localhost:3000",
    });
    expect(redacted.BETTER_AUTH_SECRET).not.toBe("abcdefghijklmnop");
    expect(redacted.ANTHROPIC_API_KEY).not.toContain("1234567890");
    expect(redacted.APP_URL).toBe("http://localhost:3000");
  });
});

describe("migration discovery", () => {
  it("returns timestamp-ordered migrations that contain SQL", () => {
    const dir = tempDir("qtt-migrations-");
    for (const name of ["20260101000000_b", "20250101000000_a", "20240101000000_empty"]) {
      fs.mkdirSync(path.join(dir, name), { recursive: true });
    }
    fs.writeFileSync(path.join(dir, "20260101000000_b", "migration.sql"), "SELECT 2;");
    fs.writeFileSync(path.join(dir, "20250101000000_a", "migration.sql"), "SELECT 1;");
    fs.writeFileSync(path.join(dir, "migration_lock.toml"), 'provider = "postgresql"');

    expect(migrateMod.listMigrations(dir)).toEqual([
      "20250101000000_a",
      "20260101000000_b",
    ]);
  });

  it("ships every repository migration as SQL", () => {
    const migrations = migrateMod.listMigrations(path.join(root, "prisma", "migrations"));
    expect(migrations.length).toBeGreaterThan(5);
    for (const name of migrations) {
      const sql = fs.readFileSync(path.join(root, "prisma", "migrations", name, "migration.sql"), "utf8");
      expect(sql.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("packaging configures", () => {
  it("keeps the Inno script pointed at the staged Windows bundle", () => {
    const iss = fs.readFileSync(path.join(root, "installer", "windows", "QuotetoTax.iss"), "utf8");
    expect(iss).toContain("build\\win-x64\\bundle");
    expect(iss).toContain("PrivilegesRequired=lowest");
    expect(iss).toMatch(/AppId=\{\{/);
  });

  it("has a tag-driven release workflow that builds and checksums artifacts", () => {
    const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8");
    expect(workflow).toContain("tags: [\"v*\"]");
    expect(workflow).toContain("installer/stage.mjs");
    expect(workflow).toContain("installer/smoke.mjs");
    expect(workflow).toContain("SHA256SUMS.txt");
    expect(workflow).toMatch(/uses: actions\/checkout@[a-f0-9]{40}/);
  });

  it("publishes releases with the repository's own token", () => {
    // The repo is public, so GITHUB_TOKEN can create the release and upload the
    // installers - no personal access token or cross-repo secret is needed.
    const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8");
    expect(workflow).toContain("contents: write");
    expect(workflow).not.toContain("RELEASES_TOKEN");
    expect(workflow).not.toContain("QuotetoTax-releases");
    expect(workflow).not.toContain("generate_release_notes: true");
    expect(workflow).toContain("SHA256SUMS.txt");
  });

  it("has the npm scripts the docs point at", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["installer:stage"]).toBe("node installer/stage.mjs");
    expect(pkg.scripts["installer:smoke"]).toBe("node installer/smoke.mjs");
  });

  it("documents downloading the desktop build", () => {
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    expect(readme).toContain("Download and install (Windows / macOS)");
    expect(readme).toContain("SHA256SUMS.txt");
    const guide = fs.readFileSync(path.join(root, "docs", "installer.md"), "utf8");
    expect(guide).toContain("installer/runtime-manifest.json");
    expect(guide).toContain("config.env");
  });
});

describe("upgrade restarts a stale server", () => {
  it("compares the running build id with the installed bundle", () => {
    expect(installMod.isStaleBuild("abc", "abc")).toBe(false);
    expect(installMod.isStaleBuild("abc", "def")).toBe(true);
    // A server from <= 0.1.2 reports no build id: restart once to pick it up.
    expect(installMod.isStaleBuild(undefined, "def")).toBe(true);
    expect(installMod.isStaleBuild(null, "def")).toBe(true);
    // Unknown installed bundle (older layout): never force a restart loop.
    expect(installMod.isStaleBuild("abc", "")).toBe(false);
    expect(installMod.isStaleBuild(undefined, "")).toBe(false);
  });

  it("reads the BUILD_ID of the installed bundle", () => {
    const dir = tempDir("qtt-buildid-");
    fs.mkdirSync(path.join(dir, "app", ".next"), { recursive: true });
    fs.writeFileSync(path.join(dir, "app", ".next", "BUILD_ID"), "build-123\n");
    expect(installMod.readInstalledBuildId({ appDir: path.join(dir, "app") })).toBe("build-123");
    expect(installMod.readInstalledBuildId({ appDir: path.join(dir, "missing") })).toBe("");
  });

  it("stops the previous build before opening the new one", () => {
    const iss = fs.readFileSync(path.join(root, "installer", "windows", "QuotetoTax.iss"), "utf8");
    const stopIndex = iss.indexOf('launcher\\main.mjs"" stop');
    const openIndex = iss.indexOf('launcher\\main.mjs"""; WorkingDir: "{app}"; Description');
    expect(stopIndex).toBeGreaterThan(-1);
    expect(openIndex).toBeGreaterThan(stopIndex);
    // A RunOnceId in [Run] would skip the stop on every upgrade after the first.
    const runSection = iss.slice(iss.indexOf("[Run]"), iss.indexOf("[UninstallRun]"));
    expect(runSection).not.toContain("RunOnceId");
  });

  it("reports the booted build on the health probe", () => {
    const route = fs.readFileSync(path.join(root, "src", "app", "api", "health", "route.ts"), "utf8");
    expect(route).toContain("buildId");
    const instrumentation = fs.readFileSync(path.join(root, "src", "instrumentation.ts"), "utf8");
    expect(instrumentation).toContain("captureBuildId");
  });
});

describe("local account recovery", () => {
  it("hashes passwords in the format Better Auth verifies", async () => {
    const { verifyPassword } = await import("@better-auth/utils/password");
    const hash = await passwordMod.hashPassword("SecureP@ssw0rd123");
    // Better Auth's own hash shape: 16-byte hex salt + 64-byte scrypt key.
    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(await verifyPassword(hash, "SecureP@ssw0rd123")).toBe(true);
    expect(await verifyPassword(hash, "SecureP@ssw0rd124")).toBe(false);
  });

  it("ships and documents the launcher recovery command", () => {
    const launcher = fs.readFileSync(path.join(root, "installer", "main.mjs"), "utf8");
    expect(launcher).toContain('command === "reset-password"');
    expect(launcher).toContain("QTT_RESET_PASSWORD");
    const stage = fs.readFileSync(path.join(root, "installer", "stage.mjs"), "utf8");
    expect(stage).toContain("app-reset-password.mjs");
    const recovery = fs.readFileSync(path.join(root, "installer", "app-reset-password.mjs"), "utf8");
    expect(recovery).toContain('"providerId"');
    expect(recovery).toContain('"twoFactor"');
    const guide = fs.readFileSync(path.join(root, "docs", "installer.md"), "utf8");
    expect(guide).toContain("reset-password --email");
  });
});

describe("managed cluster reuse", () => {
  it("reads the port a partial install already wrote", () => {
    const dir = tempDir("qtt-pgconf-");
    expect(postgresMod.readClusterPort(dir)).toBeNull();

    fs.writeFileSync(
      path.join(dir, "postgresql.conf"),
      ["# --- QuotetoTax managed cluster ---", "listen_addresses = '127.0.0.1'", "port = 55437", ""].join("\n"),
    );
    expect(postgresMod.readClusterPort(dir)).toBe(55437);
    expect(postgresMod.isClusterInitialised(dir)).toBe(false);

    fs.writeFileSync(path.join(dir, "PG_VERSION"), "17\n");
    expect(postgresMod.isClusterInitialised(dir)).toBe(true);
  });
});

describe("app environment", () => {
  it("does not leak host AI keys when setup chose offline mode", () => {
    const dir = tempDir("qtt-appenv-");
    process.env.OPENAI_API_KEY = "sk-host-shell";
    process.env.ANTHROPIC_API_KEY = "sk-ant-host-shell";
    try {
      const env = installMod.appEnvFromConfig(
        {
          DATABASE_URL: "postgresql://quotetotax:pw@127.0.0.1:55432/quotetotax",
          STORAGE_DIR: path.join(dir, "attachments"),
          AI_PROVIDER: "none",
        },
        { storageDir: path.join(dir, "attachments"), logDir: path.join(dir, "logs") },
      );
      expect(env.OPENAI_API_KEY).toBeUndefined();
      expect(env.ANTHROPIC_API_KEY).toBeUndefined();
      expect(env.NODE_ENV).toBe("production");
      expect(env.DATABASE_URL).toBe("postgresql://quotetotax:pw@127.0.0.1:55432/quotetotax");
      expect(fs.existsSync(env.STORAGE_DIR)).toBe(true);
    } finally {
      delete process.env.OPENAI_API_KEY;
      delete process.env.ANTHROPIC_API_KEY;
    }
  });

  it("passes the configured provider key through", () => {
    const dir = tempDir("qtt-appenv-ai-");
    const env = installMod.appEnvFromConfig(
      {
        DATABASE_URL: "postgresql://x/y",
        STORAGE_DIR: path.join(dir, "attachments"),
        AI_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "sk-ant-config",
        ANTHROPIC_BASE_URL: "https://api.anthropic.com",
        ANTHROPIC_MODEL: "claude-3-5-haiku-latest",
      },
      { storageDir: path.join(dir, "attachments"), logDir: path.join(dir, "logs") },
    );
    expect(env.ANTHROPIC_API_KEY).toBe("sk-ant-config");
    expect(env.AI_PROVIDER).toBe("anthropic");
  });
});
