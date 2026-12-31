#!/bin/sh
# Copy the browser prototype's static files into the repository root so
# GitHub Pages serves the game at https://locahost.app/.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
[ -f "$here/public/wsrelay.js" ] || { echo "missing public/wsrelay.js; run npm run build:relay" >&2; exit 1; }
[ -f "$here/distros/manifest.json" ] || { echo "missing distros/manifest.json; run npm run build:image" >&2; exit 1; }

cp "$here/public/index.html" "$root/index.html"
cp "$here/public/app.js" "$root/app.js"
cp "$here/public/vm-sw.js" "$root/vm-sw.js"
cp "$here/public/vm-ws.js" "$root/vm-ws.js"
cp "$here/public/wsrelay.js" "$root/wsrelay.js"

rm -rf "$root/vendor/unkernel"
mkdir -p "$root/vendor/unkernel/_chunks"
cp "$here/node_modules/unkernel/dist/web.mjs" "$root/vendor/unkernel/web.mjs"
cp "$here/node_modules/unkernel/dist/_chunks/core.mjs" "$root/vendor/unkernel/_chunks/core.mjs"
cp "$here/node_modules/unkernel/dist/_chunks/client.mjs" "$root/vendor/unkernel/_chunks/client.mjs"
cp "$here/node_modules/unkernel/dist/unkernel.wasm" "$root/vendor/unkernel/unkernel.wasm"
cp "$here/node_modules/unkernel/LICENSE" "$here/node_modules/unkernel/LICENSE-MIT" "$here/node_modules/unkernel/THIRD-PARTY.md" "$root/vendor/unkernel/"

rm -rf "$root/distros"
mkdir -p "$root/distros"
cp "$here"/distros/lokarta-*.erofs.zip "$root/distros/"
cp "$here/distros/manifest.json" "$root/distros/manifest.json"

touch "$root/.nojekyll"
echo "root static site updated from browser/"
