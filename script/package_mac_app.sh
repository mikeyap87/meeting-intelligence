#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACKAGE_DIR="$ROOT_DIR/mac-app"
HELPER_PACKAGE_DIR="$ROOT_DIR/desktop-helper"
BUILD_DIR="$ROOT_DIR/.mac-app-build"
HELPER_BUILD_DIR="$ROOT_DIR/.swiftpm-build"
MODULE_CACHE="$ROOT_DIR/.swiftpm-module-cache"
DIST_DIR="$ROOT_DIR/dist"
APP_NAME="Meeting Intelligence"
APP_DIR="$DIST_DIR/$APP_NAME.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
EXECUTABLE_NAME="Meeting Intelligence"
ICON_PATH="$ROOT_DIR/assets/app-icon/MeetingIntelligence.icns"
NODE_BINARY="${NODE_BINARY:-$(command -v node)}"
SIGN_IDENTITY="${MEETING_INTELLIGENCE_SIGN_IDENTITY:-Meeting Intelligence Developer}"

mkdir -p "$DIST_DIR" "$BUILD_DIR" "$MODULE_CACHE"
rm -rf "$APP_DIR"

swift build \
  --package-path "$PACKAGE_DIR" \
  --scratch-path "$BUILD_DIR" \
  -c release \
  -Xcc "-fmodules-cache-path=$MODULE_CACHE"

swift build \
  --package-path "$HELPER_PACKAGE_DIR" \
  --scratch-path "$HELPER_BUILD_DIR" \
  -Xcc "-fmodules-cache-path=$MODULE_CACHE"

BINARY_DIR="$(swift build --package-path "$PACKAGE_DIR" --scratch-path "$BUILD_DIR" -c release --show-bin-path)"
BINARY_PATH="$BINARY_DIR/MeetingIntelligenceApp"
HELPER_BINARY_DIR="$(swift build --package-path "$HELPER_PACKAGE_DIR" --scratch-path "$HELPER_BUILD_DIR" --show-bin-path)"
HELPER_BINARY_PATH="$HELPER_BINARY_DIR/MeetingDesktopHelper"

mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"
cp "$BINARY_PATH" "$MACOS_DIR/$EXECUTABLE_NAME"
chmod +x "$MACOS_DIR/$EXECUTABLE_NAME"
cp "$HELPER_BINARY_PATH" "$MACOS_DIR/MeetingDesktopHelper"
chmod +x "$MACOS_DIR/MeetingDesktopHelper"
if [[ -n "$NODE_BINARY" && -x "$NODE_BINARY" ]]; then
  cp "$NODE_BINARY" "$MACOS_DIR/node"
  chmod +x "$MACOS_DIR/node"
else
  echo "warning: Node binary was not found; the app will fall back to system Node." >&2
fi
printf "%s\n" "$ROOT_DIR" > "$RESOURCES_DIR/ProjectRoot.txt"
if [[ -f "$ICON_PATH" ]]; then
  cp "$ICON_PATH" "$RESOURCES_DIR/AppIcon.icns"
fi

cat > "$CONTENTS_DIR/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>$APP_NAME</string>
  <key>CFBundleExecutable</key>
  <string>$EXECUTABLE_NAME</string>
  <key>CFBundleIdentifier</key>
  <string>local.meeting-intelligence.app</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$APP_NAME</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
  <key>NSMicrophoneUsageDescription</key>
  <string>Meeting Intelligence can record microphone audio when you start a desktop recording.</string>
  <key>NSScreenCaptureUsageDescription</key>
  <string>Meeting Intelligence can record a selected screen or meeting window when you start a desktop recording.</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST

if codesign --force --deep --timestamp=none --sign "$SIGN_IDENTITY" "$APP_DIR" >/dev/null 2>&1; then
  echo "Signed with local identity: $SIGN_IDENTITY"
else
  echo "warning: Could not sign with '$SIGN_IDENTITY'; falling back to ad-hoc signing." >&2
  codesign --force --deep --sign - "$APP_DIR" >/dev/null
fi

echo "Created $APP_DIR"
echo "Open it with: open \"$APP_DIR\""
