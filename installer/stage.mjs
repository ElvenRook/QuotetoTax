#!/usr/bin/env node
/**
 * Assemble a shippable QuotetoTax bundle for one OS/arch.
 *
 * Inputs: a production build (`npm run build` - which also prunes the
 * standalone output) plus the pinned runtime manifest.
 * Output: installer/build/<target>/bundle containing the app, the bundled Node
 * runtime, the launcher and the Prisma migration files.
 *
 * Runs on any host: the Node runtime is only *downloaded* for the target being
 * staged, never executed, so a Windows machine can stage a macOS bundle and
 * vice versa (extraction uses the host's tar/unzip).
 */
import fs from "node:fs";
import path from "node:path";
import { ensureRuntime } from "./lib/download.mjs";
import { loadManifest, targetFor } from "./lib/runtime-manifest.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const target = arg("target", targetFor());
const version = arg("version", JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8")).version);
const outRoot = path.resolve(arg("out", path.join(repoRoot, "installer", "build", target)));
const bundle = path.join(outRoot, "bundle");
const cacheDir = path.join(repoRoot, "installer", ".cache");

function fail(message) {
  console.error(`[stage] ${message}`);
  process.exit(1);
}

function copy(source, destination) {
  if (!fs.existsSync(source)) fail(`Missing build input: ${source}`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true, dereference: true });
}

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

const standalone = path.join(repoRoot, ".next", "standalone");
if (!fs.existsSync(path.join(standalone, "server.js"))) {
  fail("No standalone build found. Run `npm run build` first.");
}

fs.rmSync(bundle, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
fs.mkdirSync(bundle, { recursive: true });

// ---- application ---------------------------------------------------------
copy(standalone, path.join(bundle, "app"));
copy(path.join(repoRoot, ".next", "static"), path.join(bundle, "app", ".next", "static"));
copy(path.join(repoRoot, "public"), path.join(bundle, "app", "public"));
copy(
  path.join(repoRoot, "docs", "getting-started.md"),
  path.join(bundle, "app", "docs", "getting-started.md"),
);
copy(path.join(repoRoot, "installer", "app-migrate.mjs"), path.join(bundle, "app", "installer-migrate.mjs"));
// Local account recovery (launcher `reset-password`); runs in the app dir so
// `pg` resolves from the standalone node_modules, like the migrate runner.
copy(path.join(repoRoot, "installer", "app-reset-password.mjs"), path.join(bundle, "app", "installer-reset-password.mjs"));

// The Prisma client is part of the standalone trace; keep a fallback copy for
// builds where tracing misses a generated file.
const prismaClient = path.join(bundle, "app", "node_modules", ".prisma");
if (!fs.existsSync(path.join(prismaClient, "client")) && fs.existsSync(path.join(repoRoot, "node_modules", ".prisma"))) {
  copy(path.join(repoRoot, "node_modules", ".prisma"), prismaClient);
}

// ---- migrations + launcher ----------------------------------------------
copy(path.join(repoRoot, "prisma", "schema.prisma"), path.join(bundle, "prisma", "schema.prisma"));
copy(path.join(repoRoot, "prisma", "migrations"), path.join(bundle, "prisma", "migrations"));
copy(path.join(repoRoot, "installer", "lib"), path.join(bundle, "launcher", "lib"));
copy(path.join(repoRoot, "installer", "setup"), path.join(bundle, "launcher", "setup"));
copy(path.join(repoRoot, "installer", "main.mjs"), path.join(bundle, "launcher", "main.mjs"));
copy(path.join(repoRoot, "installer", "runtime-manifest.json"), path.join(bundle, "runtime-manifest.json"));
if (fs.existsSync(path.join(repoRoot, "LICENSE"))) {
  copy(path.join(repoRoot, "LICENSE"), path.join(bundle, "LICENSE"));
}
fs.writeFileSync(path.join(bundle, "VERSION"), `${version}\n`);

// ---- bundled Node runtime ------------------------------------------------
const manifest = loadManifest(path.join(repoRoot, "installer", "runtime-manifest.json"));
await ensureRuntime({
  manifest,
  name: "node",
  target,
  destination: path.join(bundle, "runtime", "node"),
  cacheDir,
  onLog: (line) => console.log(`[stage] ${line}`),
  onProgress: ({ received, total }) => {
    if (total > 0 && received % (10 * 1024 * 1024) < 1024 * 1024) {
      console.log(`[stage] node download ${Math.round((received / total) * 100)}%`);
    }
  },
});

// ---- per-OS convenience launchers ---------------------------------------
if (target === "win-x64") {
  // wscript runs the launcher without a console window; the .cmd files remain
  // for troubleshooting and for environments that block Windows Script Host.
  fs.writeFileSync(
    path.join(bundle, "launcher", "start-hidden.vbs"),
    [
      'Set fso = CreateObject("Scripting.FileSystemObject")',
      "base = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))",
      'Set sh = CreateObject("WScript.Shell")',
      "sh.CurrentDirectory = base",
      'sh.Run """" & base & "\\runtime\\node\\node.exe"" """ & base & "\\launcher\\main.mjs""", 0, False',
      "",
    ].join("\r\n"),
  );
  fs.writeFileSync(
    path.join(bundle, "launcher", "stop-hidden.vbs"),
    [
      'Set fso = CreateObject("Scripting.FileSystemObject")',
      "base = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))",
      'Set sh = CreateObject("WScript.Shell")',
      "sh.CurrentDirectory = base",
      'sh.Run """" & base & "\\runtime\\node\\node.exe"" """ & base & "\\launcher\\main.mjs"" stop", 0, False',
      "",
    ].join("\r\n"),
  );
  fs.writeFileSync(
    path.join(bundle, "Start QuotetoTax.cmd"),
    [
      "@echo off",
      "setlocal",
      'cd /d "%~dp0"',
      '"runtime\\node\\node.exe" "launcher\\main.mjs" %*',
      "endlocal",
      "",
    ].join("\r\n"),
  );
  fs.writeFileSync(
    path.join(bundle, "Stop QuotetoTax.cmd"),
    ["@echo off", "setlocal", 'cd /d "%~dp0"', '"runtime\\node\\node.exe" "launcher\\main.mjs" stop', "endlocal", ""].join(
      "\r\n",
    ),
  );
} else {
  for (const [name, args] of [
    ["Start QuotetoTax.command", ""],
    ["Stop QuotetoTax.command", " stop"],
  ]) {
    const file = path.join(bundle, name);
    fs.writeFileSync(
      file,
      ["#!/bin/sh", 'cd "$(dirname "$0")" || exit 1', `exec ./runtime/node/bin/node launcher/main.mjs${args}`, ""].join("\n"),
    );
    fs.chmodSync(file, 0o755);
  }
}

fs.writeFileSync(
  path.join(bundle, "README.txt"),
  [
    `QuotetoTax ${version} (${target})`,
    "",
    "Start:  double-click the QuotetoTax shortcut (or Start QuotetoTax).",
    "        The first run opens a setup page, downloads PostgreSQL once and",
    "        asks for an optional AI provider key.",
    "Stop:   run Stop QuotetoTax (the app also keeps running in the background",
    "        until you stop it or sign out).",
    "",
    "Your data lives in the QuotetoTax folder in your user data directory",
    "(shown by `node launcher/main.mjs status`), never in this install folder.",
    "Uninstalling keeps that data unless you delete it yourself.",
    "",
  ].join("\n"),
);

const size = dirSize(bundle);
console.log(`[stage] bundled ${target} -> ${bundle}`);
console.log(`[stage] size: ${(size / (1024 * 1024)).toFixed(1)} MB (includes Node runtime)`);
