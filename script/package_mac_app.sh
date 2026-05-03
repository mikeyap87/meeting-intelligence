#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACKAGE_DIR="$ROOT_DIR/mac-app"
BUILD_DIR="$ROOT_DIR/.mac-app-build"
MODULE_CACHE="$ROOT_DIR/.swiftpm-module-cache"
DIST_DIR="$ROOT_DIR/dist"
APP_NAME="Meeting Intelligence"
APP_DIR="$DIST_DIR/$APP_NAME.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
EXECUTABLE_NAME="Meeting Intelligence"
ICON_PATH="$ROOT_DIR/assets/app-icon/MeetingIntelligence.icns"

mkdir -p "$DIST_DIR" "$BUILD_DIR" "$MODULE_CACHE"
rm -rf "$APP_DIR"

swift build \
  --package-path "$PACKAGE_DIR" \
  --scratch-path "$BUILD_DIR" \
  -c release \
  -Xcc "-fmodules-cache-path=$MODULE_CACHE"

BINARY_DIR="$(swift build --package-path "$PACKAGE_DIR" --scratch-path "$BUILD_DIR" -c release --show-bin-path)"
BINARY_PATH="$BINARY_DIR/MeetingIntelligenceApp"

mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"
cp "$BINARY_PATH" "$MACOS_DIR/$EXECUTABLE_NAME"
chmod +x "$MACOS_DIR/$EXECUTABLE_NAME"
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

codesign --force --deep --sign - "$APP_DIR" >/dev/null

echo "Created $APP_DIR"
echo "Open it with: open \"$APP_DIR\""
