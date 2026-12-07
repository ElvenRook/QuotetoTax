#!/usr/bin/env bash
# Build a drag-install macOS .dmg from a staged bundle.
#
#   bash installer/macos/make-dmg.sh <bundle-dir> <version> <arch> [out-dir]
#
# Optional signing / notarization (GitHub Actions secrets):
#   MACOS_SIGN_IDENTITY   e.g. "Developer ID Application: Name (TEAMID)"
#   APPLE_ID, APPLE_TEAM_ID, APPLE_APP_PASSWORD
set -euo pipefail

BUNDLE="${1:?usage: make-dmg.sh <bundle-dir> <version> <arch> [out-dir]}"
VERSION="${2:?version required}"
ARCH="${3:?arch required}"
OUTDIR="${4:-$(cd "$(dirname "$0")/.." && pwd)/out}"

mkdir -p "$OUTDIR"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
APP="$STAGE/QuotetoTax.app"

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
ditto "$BUNDLE" "$APP/Contents/Resources"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>QuotetoTax</string>
  <key>CFBundleDisplayName</key><string>QuotetoTax</string>
  <key>CFBundleIdentifier</key><string>com.quotetotax.desktop</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>QuotetoTax</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

cat > "$APP/Contents/MacOS/QuotetoTax" <<'LAUNCHER'
#!/bin/sh
RESOURCES="$(cd "$(dirname "$0")/../Resources" && pwd)"
exec "$RESOURCES/runtime/node/bin/node" "$RESOURCES/launcher/main.mjs" "$@"
LAUNCHER
chmod +x "$APP/Contents/MacOS/QuotetoTax"

# Remove quarantine attributes inherited from any archive download.
xattr -cr "$APP" 2>/dev/null || true

if [[ -n "${MACOS_SIGN_IDENTITY:-}" ]]; then
  echo "Signing with: $MACOS_SIGN_IDENTITY"
  codesign --force --deep --options runtime --timestamp \
    --sign "$MACOS_SIGN_IDENTITY" "$APP"
else
  echo "No MACOS_SIGN_IDENTITY set - applying an ad-hoc signature."
  codesign --force --deep --sign - "$APP" || true
fi

ln -s /Applications "$STAGE/Applications"
DMG="$OUTDIR/QuotetoTax-${VERSION}-${ARCH}.dmg"
rm -f "$DMG"
hdiutil create -volname "QuotetoTax" -srcfolder "$STAGE" -ov -format UDZO "$DMG"

if [[ -n "${APPLE_ID:-}" && -n "${APPLE_TEAM_ID:-}" && -n "${APPLE_APP_PASSWORD:-}" ]]; then
  echo "Notarizing…"
  xcrun notarytool submit "$DMG" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
    --password "$APPLE_APP_PASSWORD" --wait
  xcrun stapler staple "$DMG"
fi

echo "Built $DMG"
