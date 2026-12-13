#!/bin/bash
# Baut die Kamera-Brücke und das Start-Programm „Filmsimulation Studio.app“ neu.
# Voraussetzung: Xcode-Befehlszeilenwerkzeuge (xcode-select --install)
set -e
cd "$(dirname "$0")/.."

if ! command -v swiftc >/dev/null 2>&1; then
  echo "✗ swiftc fehlt. Bitte zuerst ausführen:  xcode-select --install"
  exit 1
fi

echo "→ Kamera-Brücke kompilieren (Apple-Chip + Intel)"
B="$(mktemp -d)"
if swiftc -O -target arm64-apple-macos11 -o "$B/arm64" bridge/FujiBridge.swift \
   && swiftc -O -target x86_64-apple-macos11 -o "$B/x86_64" bridge/FujiBridge.swift; then
  lipo -create -output "$B/fujibridge" "$B/arm64" "$B/x86_64"
else
  echo "  (Universal-Build nicht möglich – baue nur für diesen Mac)"
  swiftc -O -o "$B/fujibridge" bridge/FujiBridge.swift
fi
mv -f "$B/fujibridge" bridge/fujibridge   # ersetzen statt überschreiben (laufende Brücke bleibt intakt)

echo "→ Start-Programm bauen"
APP="Filmsimulation Studio.app"
BUNDLE_ID="${BUNDLE_ID:-local.filmsimstudio}"
TMP="$(mktemp -d)/app.app"
osacompile -o "$TMP" bridge/launcher.applescript
cp icons/FilmsimStudio.icns "$TMP/Contents/Resources/applet.icns"
/usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string $BUNDLE_ID" "$TMP/Contents/Info.plist" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BUNDLE_ID" "$TMP/Contents/Info.plist"
codesign --force --deep -s - "$TMP" >/dev/null 2>&1
if [ -d "$APP" ]; then mv "$APP" "$(mktemp -d)/"; fi   # alte Version beiseitelegen (nicht löschen)
mv "$TMP" "$APP"
touch "$APP"
echo "✓ Fertig: $APP – per Doppelklick starten oder ins Dock ziehen."
