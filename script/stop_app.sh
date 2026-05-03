#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="$ROOT_DIR/.local-server.pid"
URL="http://127.0.0.1:5217"

if [[ -f "$PID_FILE" ]]; then
  PID="$(cat "$PID_FILE")"
  if [[ -n "$PID" ]] && kill -0 "$PID" >/dev/null 2>&1; then
    kill "$PID"
    echo "Stopped Meeting Intelligence server process $PID."
    rm -f "$PID_FILE"
    exit 0
  fi
  rm -f "$PID_FILE"
fi

echo "No launcher-owned server process was found."
if curl -fsS "$URL/api/health" >/dev/null 2>&1; then
  echo "A server is still responding at $URL. It was probably started manually."
fi
