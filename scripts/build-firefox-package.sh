#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
VERSION=$(node -p "require('$ROOT/manifest.firefox.json').version")
DIST="$ROOT/dist"
STAGE="$DIST/tuzhua-image-grabber-firefox-$VERSION"
ZIP="$DIST/tuzhua-image-grabber-firefox-$VERSION.zip"

rm -rf "$STAGE" "$ZIP"
mkdir -p "$STAGE/icons"

for file in background.js content-scan.js popup.html popup.css popup.js i18n.js license.js dev-config.js pricing.html pricing.js privacy.html support.html; do
  cp "$ROOT/$file" "$STAGE/$file"
done

cp "$ROOT/manifest.firefox.json" "$STAGE/manifest.json"
cp -R "$ROOT/_locales" "$STAGE/_locales"

cat > "$STAGE/dev-config.js" <<'EOF'
window.TUZHUA_DEV_CONFIG = {
  unlimitedDownloads: false
};
EOF

for size in 16 32 48 128; do
  cp "$ROOT/icons/icon$size.png" "$STAGE/icons/icon$size.png"
done

(cd "$STAGE" && zip -q -r "$ZIP" .)

printf '%s\n' "$ZIP"
