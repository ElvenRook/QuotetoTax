import { execSync } from "child_process";

// Step 1: Start Next.js app
console.log("Starting Next.js app...");
execSync("npx prisma migrate deploy && npx next start --port 3000", {
  cwd: process.cwd(),
  env: { ...process.env, PORT: "3000" },
  stdio: "ignore",
});
