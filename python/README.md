# Agent Canvas Python service

A dependency-free, read-only project intelligence service for Agent Canvas.
It gives the UI a fast local view of a workspace without re-parsing the whole
project in the browser or in an LLM prompt.

## Run

```bash
npm run service:python
```

The default address is `http://127.0.0.1:8765`. Workspace roots default to the
directory the service was started from. Add more roots with the platform path
separator:

```bash
AGENT_CANVAS_SERVICE_ROOTS="/path/one:/path/two" npm run service:python
```

On Windows PowerShell:

```powershell
$env:AGENT_CANVAS_SERVICE_ROOTS = "C:\work\one;C:\work\two"
npm run service:python
```

## Authentication

Bind to loopback for normal local use. If the service must listen on a
non-loopback address, set a token first; the service refuses to start without
one:

```bash
AGENT_CANVAS_SERVICE_TOKEN="$(openssl rand -hex 32)" \
  python3 -m agent_canvas_service --host 0.0.0.0
```

Send it as `Authorization: Bearer <token>`. The token is never written to disk
or printed.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness and service version |
| `GET` | `/v1/system` | Python, platform, cwd, allowed roots |
| `GET` | `/v1/projects/tree?path=...&depth=3` | Bounded directory tree |
| `POST` | `/v1/projects/analyze` | Language, manifest, stack, Git, size, and symbol summary |
| `POST` | `/v1/projects/search` | Literal text search with limits |
| `GET` | `/v1/git/status?path=...` | Branch, ahead/behind, changed files |

`/v1/projects/analyze` body:

```json
{ "path": "/path/to/project", "max_files": 5000 }
```

`/v1/projects/search` body:

```json
{
  "path": "/path/to/project",
  "query": "createConversation",
  "case_sensitive": false,
  "max_results": 100
}
```

## Safety boundaries

- Paths are resolved and must stay inside `AGENT_CANVAS_SERVICE_ROOTS`.
  Symlink escapes are rejected.
- The service never follows symlinks while walking a project.
- `.env`, keystores, private keys, credentials, and other secret-bearing files
  are skipped by analysis, tree, and search.
- `node_modules`, build output, caches, and VCS internals are skipped.
- Requests are capped at 1 MiB; scanned files at 2 MiB; response sizes are
  bounded.
- Git commands run without a shell and with prompts disabled.
- The service only reads; it has no write, delete, or command-execution endpoint.

## Tests

```bash
PYTHONPATH=python python3 -m unittest discover -s python/tests -v
```
