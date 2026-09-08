import { createServer } from "node:http";
import { spawn } from "node:child_process";

const HTTP_PORT = 3000;
const HTTPS_PORT = 3001;

// HTTP → HTTPS redirect server
const redirectServer = createServer((req, res) => {
  const host = req.headers.host?.replace(/:\d+$/, "") || "localhost";
  res.writeHead(307, { Location: `https://${host}:${HTTPS_PORT}${req.url}` });
  res.end();
});

redirectServer.listen(HTTP_PORT, () => {
  console.log(`→ HTTP redirect: http://localhost:${HTTP_PORT} → https://localhost:${HTTPS_PORT}`);
});

// Next.js HTTPS dev server
const next = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--port",
    String(HTTPS_PORT),
    "--experimental-https",
    "--experimental-https-key",
    "./certificates/localhost-key.pem",
    "--experimental-https-cert",
    "./certificates/localhost.pem",
  ],
  { stdio: "inherit", cwd: process.cwd() }
);

next.on("close", (code) => {
  redirectServer.close();
  process.exit(code ?? 0);
});

process.on("SIGINT", () => {
  next.kill("SIGINT");
  redirectServer.close();
  process.exit(0);
});
