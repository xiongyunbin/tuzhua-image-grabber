#!/bin/zsh

set -eu

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
PACKAGE_NAME="Tuzhua-Image-Grabber-Friend-Test-$VERSION"
STAGE_DIR="$ROOT_DIR/dist/$PACKAGE_NAME"
ARCHIVE_PATH="$ROOT_DIR/dist/$PACKAGE_NAME.zip"

RUNTIME_FILES=(
  manifest.json
  background.js
  content-scan.js
  popup.html
  popup.css
	  popup.js
	  i18n.js
  license.js
  dev-config.js
  pricing.html
  pricing.js
  privacy.html
  support.html
)

rm -rf "$STAGE_DIR"
rm -f "$ARCHIVE_PATH"
mkdir -p "$STAGE_DIR/extension/icons"

for file in "${RUNTIME_FILES[@]}"; do
  cp "$ROOT_DIR/$file" "$STAGE_DIR/extension/$file"
done

cp -R "$ROOT_DIR/_locales" "$STAGE_DIR/extension/_locales"

printf '%s\n' \
  'window.TUZHUA_DEV_CONFIG = {' \
  '  unlimitedDownloads: true' \
  '};' \
  > "$STAGE_DIR/extension/dev-config.js"

for size in 16 32 48 128; do
  cp "$ROOT_DIR/icons/icon$size.png" "$STAGE_DIR/extension/icons/icon$size.png"
done
cp "$ROOT_DIR/friend-test/开始安装.html" "$STAGE_DIR/START-HERE.html"

(
  cd "$ROOT_DIR/dist"
  zip -qry "$PACKAGE_NAME.zip" "$PACKAGE_NAME"
)

printf '%s\n' "$ARCHIVE_PATH"
