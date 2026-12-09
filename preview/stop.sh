#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${PREVIEW_STATE_DIR:-$ROOT/.preview-state}"
PID_FILE="$STATE_DIR/preview.pid"

if [[ ! -f "$PID_FILE" ]]; then
  echo "preview is not running"
  exit 0
fi

PID="$(cat "$PID_FILE" 2>/dev/null || true)"
if [[ -n "${PID:-}" ]] && kill -0 "$PID" 2>/dev/null; then
  kill "$PID"
  for _ in $(seq 1 40); do
    if ! kill -0 "$PID" 2>/dev/null; then break; fi
    sleep 0.1
  done
  if kill -0 "$PID" 2>/dev/null; then
    kill -9 "$PID" 2>/dev/null || true
  fi
  echo "preview stopped (pid $PID)"
else
  echo "preview is not running"
fi
rm -f "$PID_FILE"
