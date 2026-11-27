"""Workspace boundary and secret-file rules for the Python service."""

from __future__ import annotations

import hmac
import os
from pathlib import Path


class WorkspaceError(ValueError):
    """A path is outside every configured workspace root."""


SENSITIVE_NAMES = {
    ".env",
    ".env.local",
    ".git-credentials",
    ".htpasswd",
    ".netrc",
    ".npmrc",
    ".pgpass",
    ".pypirc",
    "_netrc",
    "credentials",
    "credentials.json",
    "id_dsa",
    "id_ecdsa",
    "id_ed25519",
    "id_rsa",
    "keystore.properties",
    "secrets.json",
    "service-account.json",
}

SENSITIVE_SUFFIXES = (
    ".jks",
    ".key",
    ".keystore",
    ".p12",
    ".p8",
    ".pem",
    ".pfx",
)

IGNORED_DIRECTORY_NAMES = {
    ".cache",
    ".git",
    ".gradle",
    ".next",
    ".nuxt",
    ".parcel-cache",
    ".pytest_cache",
    ".react-router",
    ".ruff_cache",
    ".ssh",
    ".svelte-kit",
    ".tox",
    ".turbo",
    ".venv",
    ".vite",
    "__pycache__",
    "build",
    "coverage",
    "dist",
    "dist-electron",
    "node_modules",
    "out",
    "target",
    "vendor",
    "venv",
}

MAX_BODY_BYTES = 1_048_576
MAX_FILE_BYTES = 2_097_152


def configured_roots() -> tuple[Path, ...]:
    """Return resolved roots from the environment, defaulting to the cwd."""
    raw = os.environ.get("AGENT_CANVAS_SERVICE_ROOTS", "").strip()
    candidates = (
        [part for part in raw.split(os.pathsep) if part.strip()] if raw else []
    )
    roots: list[Path] = []
    for value in candidates or [str(Path.cwd())]:
        try:
            roots.append(Path(value).expanduser().resolve(strict=True))
        except (OSError, RuntimeError):
            continue
    if not roots:
        roots.append(Path.cwd().resolve())
    return tuple(dict.fromkeys(roots))


def resolve_workspace(raw_path: str | None, roots: tuple[Path, ...]) -> Path:
    """Resolve a user path and reject anything outside the configured roots."""
    if not roots:
        raise WorkspaceError("No workspace roots are configured")
    candidate_value = (raw_path or "").strip() or str(roots[0])
    try:
        candidate = Path(candidate_value).expanduser().resolve(strict=True)
    except (OSError, RuntimeError) as error:
        raise WorkspaceError(f"Workspace does not exist: {candidate_value}") from error

    if not candidate.is_dir():
        raise WorkspaceError(f"Workspace is not a directory: {candidate_value}")

    for root in roots:
        if candidate == root or root in candidate.parents:
            return candidate
    raise WorkspaceError(
        "Workspace is outside the configured roots. "
        "Set AGENT_CANVAS_SERVICE_ROOTS to allow it."
    )


def is_sensitive_file(path: Path) -> bool:
    name = path.name.lower()
    if name in SENSITIVE_NAMES or name.startswith(".env."):
        return True
    return name.endswith(SENSITIVE_SUFFIXES)


def should_skip_directory(name: str) -> bool:
    return name.lower() in IGNORED_DIRECTORY_NAMES


def token_matches(expected: str, supplied: str | None) -> bool:
    if not expected:
        return True
    if supplied is None:
        return False
    return hmac.compare_digest(expected, supplied)


def is_loopback(host: str) -> bool:
    return host in {"127.0.0.1", "::1", "localhost"}


def is_binary(sample: bytes) -> bool:
    return b"\x00" in sample[:8192]
