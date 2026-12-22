#!/bin/bash
# Builds Outbox Studio and publishes it as a GitHub release, so every copy
# already installed offers the update next time it opens.
#
#   ./release.sh v1.1 "What changed, in a sentence or two."
#
# The app watches /releases/latest/download/latest.json, which always points
# at the newest release — so the manifest has to go up with every release,
# carrying the build number the app compares against its own.
set -euo pipefail
cd "$(dirname "$0")"

TAG="${1:-}"
NOTES="${2:-}"
if [ -z "$TAG" ]; then
    echo "Usage: ./release.sh <tag> [notes]    e.g. ./release.sh v1.1 \"Fixes spacing on import.\"" >&2
    exit 1
fi

./build.sh
BUILD="$(cat dist/.build)"
ZIP="dist/Outbox-Studio.zip"

cat > dist/latest.json << JSON
{"build": $BUILD, "version": "${TAG#v} (build $BUILD)", "notes": $(printf '%s' "$NOTES" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'), "url": "https://github.com/Devsavery/outbox-studio/releases/latest/download/Outbox-Studio.zip"}
JSON

BODY="$NOTES

## Install

1. Download **Outbox-Studio.zip** below.
2. Double-click it, then drag **Outbox Studio** into your Applications folder.
3. **First time only:** right-click the app and choose **Open**, then **Open** again in the warning.

Requires macOS 13 or later. Universal: Apple Silicon and Intel.

Already have it? It will offer this update the next time you open it."

gh release create "$TAG" "$ZIP" "dist/latest.json" \
    --title "Outbox Studio ${TAG#v}" --notes "$BODY"

echo "✔ Released $TAG (build $BUILD). Installed copies will offer it on next launch."
