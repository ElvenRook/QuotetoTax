import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Prisma 7 reads connection URLs from this config file — schema.prisma no
// longer accepts `url`/`directUrl` (P1012). dotenv does not override
// already-set vars, so CI job env and shell-set values still win (same
// rule as tests/helpers/test-db.ts and playwright.config.ts).
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: env("DATABASE_URL"),
  },
});
