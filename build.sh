#!/bin/bash
# Builds Outbox Studio.app (universal: Apple Silicon + Intel) and a zip of it.
#   ./build.sh            -> dist/Outbox Studio.app and dist/Outbox-Studio.zip
#   ./build.sh --install  -> also copies it into /Applications
set -euo pipefail
cd "$(dirname "$0")"

APP_NAME="Outbox Studio"
BUNDLE_ID="com.outboxstudio.app"
EXEC="OutboxStudio"
VERSION="1.0"
BUILD="$(date +%Y%m%d%H%M)"
OUT="dist"
APP="$OUT/$APP_NAME.app"

echo "▸ Building release (arm64 + x86_64)…"
swift build -c release --arch arm64 --arch x86_64
BIN_DIR="$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)"

echo "▸ Assembling $APP…"
rm -rf "$OUT"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN_DIR/$EXEC" "$APP/Contents/MacOS/$EXEC"
cp -R "$BIN_DIR/${EXEC}_${EXEC}.bundle" "$APP/Contents/Resources/"
[ -f icon/AppIcon.icns ] && cp icon/AppIcon.icns "$APP/Contents/Resources/AppIcon.icns"

cat > "$APP/Contents/Info.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleExecutable</key><string>$EXEC</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$BUILD</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsArbitraryLoads</key><true/></dict>
</dict></plist>
PLIST

echo "▸ Ad-hoc signing…"
codesign --force --deep --sign - "$APP"

echo "▸ Zipping…"
(cd "$OUT" && ditto -c -k --keepParent "$APP_NAME.app" "Outbox-Studio.zip")

if [ "${1:-}" = "--install" ]; then
    rm -rf "/Applications/$APP_NAME.app"
    cp -R "$APP" "/Applications/$APP_NAME.app"
    echo "✔ Installed to /Applications/$APP_NAME.app"
fi

echo "$BUILD" > "$OUT/.build"
echo "✔ Done (build $BUILD): $APP"
