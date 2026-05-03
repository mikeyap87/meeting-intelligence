#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-status}"
APP_NAME="MeetingDesktopHelper"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HELPER_DIR="$ROOT_DIR/desktop-helper"
BUILD_DIR="$ROOT_DIR/.swiftpm-build"
MODULE_CACHE="$ROOT_DIR/.swiftpm-module-cache"
BUILD_ARGS=(--package-path "$HELPER_DIR" --scratch-path "$BUILD_DIR" -Xcc "-fmodules-cache-path=$MODULE_CACHE")

mkdir -p "$BUILD_DIR" "$MODULE_CACHE"
export CLANG_MODULE_CACHE_PATH="$MODULE_CACHE"

swift build "${BUILD_ARGS[@]}"
APP_BINARY="$(swift build "${BUILD_ARGS[@]}" --show-bin-path)/$APP_NAME"

case "$MODE" in
  status|run)
    "$APP_BINARY" status
    ;;
  targets|list-targets)
    "$APP_BINARY" targets
    ;;
  record)
    shift
    exec "$APP_BINARY" record "$@"
    ;;
  chunk)
    shift
    exec "$APP_BINARY" chunk "$@"
    ;;
  --debug|debug)
    shift || true
    lldb -- "$APP_BINARY" "${@:-status}"
    ;;
  --logs|logs)
    "$APP_BINARY" status
    /usr/bin/log stream --info --style compact --predicate "process == \"$APP_NAME\""
    ;;
  --telemetry|telemetry)
    "$APP_BINARY" status
    /usr/bin/log stream --info --style compact --predicate "process == \"$APP_NAME\""
    ;;
  --verify|verify)
    "$APP_BINARY" status >/dev/null
    echo "MeetingDesktopHelper built and status check completed."
    ;;
  *)
    echo "usage: $0 [status|run|targets|record|chunk|--debug|--logs|--telemetry|--verify]" >&2
    exit 2
    ;;
esac
