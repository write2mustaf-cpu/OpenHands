#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${PREVIEW_STATE_DIR:-$ROOT/.preview-state}"
PID_FILE="$STATE_DIR/preview.pid"
LOG_FILE="$STATE_DIR/preview.log"
PORT="${PREVIEW_PORT:-41730}"
HOST="${PREVIEW_HOST:-127.0.0.1}"

mkdir -p "$STATE_DIR"

if [[ -f "$PID_FILE" ]]; then
  PID="$(cat "$PID_FILE" 2>/dev/null || true)"
  if [[ -n "${PID:-}" ]] && kill -0 "$PID" 2>/dev/null; then
    echo "preview already running (pid $PID) on http://$HOST:$PORT/preview"
    exit 0
  fi
  rm -f "$PID_FILE"
fi

cd "$ROOT"
nohup node preview/server.js --host "$HOST" --port "$PORT" >>"$LOG_FILE" 2>&1 &
echo $! >"$PID_FILE"

for _ in $(seq 1 50); do
  if curl -fsS "http://$HOST:$PORT/preview/health" >/dev/null 2>&1; then
    echo "preview listening on http://$HOST:$PORT/preview"
    exit 0
  fi
  sleep 0.2
done

echo "preview failed to start; see $LOG_FILE" >&2
tail -20 "$LOG_FILE" >&2 || true
exit 1
