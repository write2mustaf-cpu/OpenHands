"""Small, dependency-free HTTP service for read-only project intelligence."""

from __future__ import annotations

import argparse
import json
import os
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .analysis import analyze_project, git_status, search_project, system_info, tree
from .security import (
    MAX_BODY_BYTES,
    WorkspaceError,
    configured_roots,
    is_loopback,
    resolve_workspace,
    token_matches,
)

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8765
DEFAULT_ORIGINS = (
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://localhost",
    "capacitor://localhost",
)


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def _as_int(value, default: int, field: str) -> int:
    if value is None or value == "":
        return default
    try:
        return int(value)
    except (TypeError, ValueError) as error:
        raise ApiError(
            HTTPStatus.BAD_REQUEST,
            f"invalid_{field}",
            f"{field} must be an integer",
        ) from error


def _origins() -> tuple[str, ...]:
    raw = os.environ.get("AGENT_CANVAS_SERVICE_ORIGINS", "").strip()
    if not raw:
        return DEFAULT_ORIGINS
    return tuple(part.strip() for part in raw.split(",") if part.strip())


class ServiceHandler(BaseHTTPRequestHandler):
    server_version = "AgentCanvasPython/1.0"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _cors_origin(self) -> str | None:
        origin = self.headers.get("Origin")
        return origin if origin in _origins() else None

    def _send_json(
        self, status: int, payload: dict, *, extra_headers: dict | None = None
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        origin = self._cors_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _error(self, error: ApiError) -> None:
        self._send_json(error.status, {"error": error.code, "message": error.message})

    def _authorize(self) -> None:
        expected = getattr(self.server, "token", "")
        if not expected:
            return
        header = self.headers.get("Authorization", "")
        supplied = header[7:].strip() if header.lower().startswith("bearer ") else None
        if supplied is None:
            supplied = self.headers.get("X-Service-Token")
        if not token_matches(expected, supplied):
            raise ApiError(HTTPStatus.UNAUTHORIZED, "unauthorized", "Invalid service token")

    def _body(self) -> dict:
        raw_length = self.headers.get("Content-Length")
        if not raw_length:
            return {}
        try:
            length = int(raw_length)
        except ValueError as error:
            raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_length", "Invalid Content-Length") from error
        if length > MAX_BODY_BYTES:
            raise ApiError(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "body_too_large", "Request body is too large")
        if length < 0:
            raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_length", "Invalid Content-Length")
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_json", "Request body must be valid JSON") from error
        if not isinstance(payload, dict):
            raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_body", "Request body must be a JSON object")
        return payload

    def _workspace(self, raw_path: str | None) -> Path:
        try:
            return resolve_workspace(raw_path, getattr(self.server, "roots"))
        except WorkspaceError as error:
            raise ApiError(HTTPStatus.FORBIDDEN, "workspace_rejected", str(error)) from error

    def _route_get(self, path: str, query: dict[str, list[str]]) -> None:
        if path == "/health":
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "service": "agent-canvas-python",
                    "version": "1.0.0",
                    "python": sys.version.split()[0],
                },
            )
            return
        if path == "/v1/system":
            self._send_json(HTTPStatus.OK, system_info(getattr(self.server, "roots")))
            return
        if path == "/v1/projects/tree":
            root = self._workspace(query.get("path", [None])[0])
            depth = _as_int(query.get("depth", ["3"])[0], 3, "depth")
            self._send_json(HTTPStatus.OK, tree(root, max_depth=depth))
            return
        if path == "/v1/git/status":
            root = self._workspace(query.get("path", [None])[0])
            self._send_json(HTTPStatus.OK, git_status(root))
            return
        raise ApiError(HTTPStatus.NOT_FOUND, "not_found", "Unknown endpoint")

    def _route_post(self, path: str) -> None:
        payload = self._body()
        if path == "/v1/projects/analyze":
            root = self._workspace(payload.get("path"))
            max_files = _as_int(payload.get("max_files"), 5000, "max_files")
            self._send_json(HTTPStatus.OK, analyze_project(root, max_files=max_files))
            return
        if path == "/v1/projects/search":
            root = self._workspace(payload.get("path"))
            query = payload.get("query")
            if not isinstance(query, str):
                raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_query", "query must be a string")
            try:
                result = search_project(
                    root,
                    query,
                    max_results=_as_int(payload.get("max_results"), 100, "max_results"),
                    max_files=_as_int(payload.get("max_files"), 5000, "max_files"),
                    case_sensitive=bool(payload.get("case_sensitive", False)),
                )
            except ValueError as error:
                raise ApiError(HTTPStatus.BAD_REQUEST, "invalid_query", str(error)) from error
            self._send_json(HTTPStatus.OK, result)
            return
        raise ApiError(HTTPStatus.NOT_FOUND, "not_found", "Unknown endpoint")

    def do_OPTIONS(self) -> None:
        origin = self._cors_origin()
        self.send_response(HTTPStatus.NO_CONTENT)
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        try:
            self._authorize()
            self._route_get(parsed.path, parse_qs(parsed.query))
        except ApiError as error:
            self._error(error)
        except Exception:  # noqa: BLE001 - never leak a traceback to the client
            self._error(ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "internal_error", "Internal service error"))

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        try:
            self._authorize()
            self._route_post(parsed.path)
        except ApiError as error:
            self._error(error)
        except Exception:  # noqa: BLE001 - never leak a traceback to the client
            self._error(ApiError(HTTPStatus.INTERNAL_SERVER_ERROR, "internal_error", "Internal service error"))


def create_server(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    *,
    roots: tuple[Path, ...] | None = None,
    token: str | None = None,
) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer((host, port), ServiceHandler)
    server.daemon_threads = True
    server.roots = roots or configured_roots()  # type: ignore[attr-defined]
    server.token = token if token is not None else os.environ.get("AGENT_CANVAS_SERVICE_TOKEN", "")  # type: ignore[attr-defined]
    return server


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Agent Canvas Python project service")
    parser.add_argument("--host", default=os.environ.get("AGENT_CANVAS_SERVICE_HOST", DEFAULT_HOST))
    parser.add_argument("--port", type=int, default=int(os.environ.get("AGENT_CANVAS_SERVICE_PORT", DEFAULT_PORT)))
    parser.add_argument("--roots", default=os.environ.get("AGENT_CANVAS_SERVICE_ROOTS", ""))
    parser.add_argument("--token", default=os.environ.get("AGENT_CANVAS_SERVICE_TOKEN", ""))
    args = parser.parse_args(argv)

    if args.roots:
        try:
            roots = tuple(
                Path(part).expanduser().resolve(strict=True)
                for part in args.roots.split(os.pathsep)
                if part.strip()
            )
        except (OSError, RuntimeError) as error:
            parser.error(f"Invalid workspace root: {error}")
    else:
        roots = configured_roots()
    if not is_loopback(args.host) and not args.token:
        parser.error("Refusing to bind a non-loopback host without --token")

    try:
        server = create_server(args.host, args.port, roots=roots, token=args.token)
    except OSError as error:
        print(f"Could not start the Python service: {error}", file=sys.stderr)
        return 1
    print(f"Agent Canvas Python service listening on http://{args.host}:{server.server_port}", flush=True)
    print("Workspace roots: " + os.pathsep.join(str(root) for root in roots), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0
