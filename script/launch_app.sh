#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
URL="http://127.0.0.1:5217"
PID_FILE="$ROOT_DIR/.local-server.pid"
LOG_FILE="$ROOT_DIR/meeting-intelligence.log"

cd "$ROOT_DIR"

if curl -fsS "$URL/api/health" >/dev/null 2>&1; then
  echo "Meeting Intelligence is already running at $URL"
else
  echo "Starting Meeting Intelligence..."
  nohup npm run dev >"$LOG_FILE" 2>&1 &
  echo "$!" >"$PID_FILE"

  for _ in {1..30}; do
    if curl -fsS "$URL/api/health" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

if ! curl -fsS "$URL/api/health" >/dev/null 2>&1; then
  echo "The dashboard did not start. Check $LOG_FILE for details." >&2
  exit 1
fi

open "$URL"
echo "Opened $URL"
echo "To stop the local server later, run: ./script/stop_app.sh"
