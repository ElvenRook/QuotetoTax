import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import reactHooks from "eslint-plugin-react-hooks";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-config-next's file pattern lists `cts` but omits `cjs`, while
    // ESLint's default discovery still lints `**/*.cjs` — without this, any
    // .cjs file trips "could not find plugin react-hooks" (our rule overrides
    // below apply to every file, but the plugin was never registered for it).
    files: ["**/*.cjs"],
    plugins: { "react-hooks": reactHooks },
  },
  {
    rules: {
      // Next.js route handlers commonly receive an unused request/params arg.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // React Compiler-era rules newly enabled by eslint-plugin-react-hooks v7
      // (shipped with eslint-config-next 16). We don't use the React Compiler,
      // and the flagged patterns (mirror refs, load-in-effect, resetting state
      // when props change) are intentional. Keep them visible but non-fatal.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
    },
  },
  // ── Server/client boundary guard ──────────────────────────────────────────
  // Prevent runtime server-only imports from leaking into client bundles.
  //
  // Enforcement layers:
  //   1. ESLint (this rule) — lint-time error for runtime imports in src/components/
  //   2. `import "server-only"` — build-time hard error if a server module
  //      is accidentally bundled into a client entry point
  //
  // Type-only imports (import type { ... }) are erased by TypeScript at
  // compile time and produce zero runtime code — they are safe in client
  // components and allowed via allowTypeImports.
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/server",
              allowTypeImports: true,
              message:
                "Server modules must not be imported in client components. Use `import type` for types only, or move shared logic to src/lib/.",
            },
          ],
          patterns: [
            {
              group: ["@/server/*"],
              allowTypeImports: true,
              message:
                "Server modules must not be imported in client components. Use `import type` for types only, or move shared logic to src/lib/.",
            },
          ],
        },
      ],
    },
  },

  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-dev/**",
    ".next-e2e/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Playwright artifacts (exist locally after any e2e run with
    // the HTML reporter; never present in CI's clean checkout):
    "playwright-report/**",
    "test-results/**",
    // QA harness scripts (Node/Playwright tooling, not app code):
    "qa/**",
    "qa-*.cjs",
    "qa-*.mjs",
    "dbg-*.mjs",
    // Local-only debug/scratch files (untracked; gitignored — never app code):
    "scratch/**",
    "diag*.mjs",
    "conn.mjs",
    "db-verify-worker-shift.mjs",
    "test-*.mjs",
  ]),
]);

export default eslintConfig;