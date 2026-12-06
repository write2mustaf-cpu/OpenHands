#!/usr/bin/env node
// Local bridge that lets the UI rebuild an uploaded APK: POST the archive to
// /build?label=..&version-name=..&version-code=.. and get a signed APK back.
// Needs the toolchain from .openhands/memory/2026-12-05-app-upload.md and
// APK_KS_PASS / APK_KEY_PASS in the environment.
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = Number(process.env.APP_BUILD_PORT ?? 12002);
const LIMIT = 200 * 1024 * 1024;

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (req.method !== "POST" || !req.url?.startsWith("/build")) {
    res.writeHead(404).end("not found");
    return;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMIT) {
      res.writeHead(413).end("too large");
      return;
    }
    chunks.push(chunk);
  }

  const query = new URL(req.url, "http://localhost").searchParams;
  const work = await mkdtemp(path.join(tmpdir(), "app-build-"));
  try {
    const input = path.join(work, "input.apk");
    await writeFile(input, Buffer.concat(chunks));
    const args = [path.join(import.meta.dirname, "app-build.mjs"), input, work];
    for (const key of ["label", "version-name", "version-code"]) {
      const value = query.get(key);
      if (value) args.push(`--${key}`, value);
    }
    await new Promise((resolve, reject) =>
      execFile(process.execPath, args, { timeout: 600_000 }, (error, _out, err) =>
        error ? reject(new Error(err || error.message)) : resolve(null),
      ),
    );
    const signed = await readFile(path.join(work, "signed.apk"));
    res.writeHead(200, { "content-type": "application/vnd.android.package-archive" });
    res.end(signed);
  } catch (error) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(String(error instanceof Error ? error.message : error));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

server.listen(PORT, () => console.log(`app-build bridge on http://127.0.0.1:${PORT}`));
