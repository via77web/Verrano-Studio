#!/usr/bin/env bash
# Builds ~/Applications/VERRANO.app and puts it on the Dock.
# Clicking it starts local Supabase (Docker), the web app and the worker if they are not running,
# then opens VERRANO in its own window. Run once from the repository:  npm run app:install
set -euo pipefail

if [[ "$(uname)" != "Darwin" ]]; then echo "This installer is for macOS."; exit 1; fi

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
APP="$HOME/Applications/VERRANO.app"
ICON_SRC="$REPO/assets/brand/verrano-icon-1024.png"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing $1. $2"; exit 1; }; }
need node   "Install Node 22+ (https://nodejs.org or: brew install node)."
need docker "Install Docker Desktop (https://www.docker.com/products/docker-desktop/)."
command -v ffmpeg >/dev/null 2>&1 || echo "⚠ FFmpeg not found. The Dock app will install, but generating and exporting videos needs it: brew install ffmpeg-full"
[[ -f "$REPO/.env.local" ]] || { echo "Create $REPO/.env.local first (see README: copy .env.example and fill in the Supabase keys)."; exit 1; }

echo "→ Installing dependencies and building VERRANO (first time takes a minute)…"
cd "$REPO"
[[ -d node_modules ]] || npm install
npm run build >/dev/null

echo "→ Creating $APP"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# Icon: PNG → iconset → icns (sips and iconutil ship with macOS)
ICONSET="$(mktemp -d)/VERRANO.iconset"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$ICON_SRC" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$ICON_SRC" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/VERRANO.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>VERRANO</string>
  <key>CFBundleDisplayName</key><string>VERRANO</string>
  <key>CFBundleIdentifier</key><string>studio.verrano.launcher</string>
  <key>CFBundleVersion</key><string>1.0</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>VERRANO</string>
  <key>CFBundleIconFile</key><string>VERRANO</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array>
</dict></plist>
PLIST

# The launcher itself (repository path baked in)
sed "s#__REPO__#$REPO#g" "$REPO/scripts/macos/launcher.sh" > "$APP/Contents/MacOS/VERRANO"
chmod +x "$APP/Contents/MacOS/VERRANO"
touch "$APP"

# Add to the Dock once (skip if already there)
if ! defaults read com.apple.dock persistent-apps 2>/dev/null | grep -q "VERRANO.app"; then
  defaults write com.apple.dock persistent-apps -array-add \
    "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>file://$APP/</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>"
  killall Dock
fi

echo "✓ VERRANO is on your Dock. Click it to start the studio."
echo "  Logs: ~/Library/Logs/VERRANO   Stop everything: npm run app:stop"
