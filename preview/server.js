#!/usr/bin/env node
/**
 * Standalone Agent Canvas preview service.
 *
 * Run `preview/start.sh` (or `node preview/server.js`) and point the Canvas
 * frontend at it with VITE_PREVIEW_URL. In the normal dev/static stacks the
 * same service is mounted on `/preview` by Vite and scripts/static-server.mjs,
 * so no second port is required.
 */
import { createServer } from "node:http";
import process from "node:process";
import { createPreviewService } from "./preview-service.mjs";

function parseArgs(argv) {
  const config = {
    host: process.env.PREVIEW_HOST || "127.0.0.1",
    port: Number.parseInt(process.env.PREVIEW_PORT ?? "41730", 10),
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--host") config.host = argv[++i];
    else if (argv[i] === "--port") config.port = Number.parseInt(argv[++i], 10);
  }
  return config;
}

const config = parseArgs(process.argv.slice(2));
const service = createPreviewService({ basePath: "/preview" });
const server = createServer((req, res) => {
  void service.handleHttp(req, res).then((handled) => {
    if (handled) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });
});
server.on("upgrade", (req, socket, head) => {
  if (service.handleUpgrade(req, socket, head)) return;
  socket.destroy();
});

server.listen(config.port, config.host, () => {
  console.log(
    `[preview] listening on http://${config.host}:${config.port}/preview`,
  );
});

let closing = false;
const shutdown = async (signal) => {
  if (closing) return;
  closing = true;
  console.log(`[preview] ${signal}; stopping sessions...`);
  await service.dispose();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3_000).unref();
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
