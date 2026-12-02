#!/usr/bin/env bash
# Rebuilds labs/golden-line/index.html (the ride with the lab panel) and labs/golden-line/textures/index.html
# (the texture lab) from StarKnightt/golden-line at a pinned commit, plus the lab changes kept in this folder.
# Needs git, node and npm. Run it from anywhere: bash labs/golden-line/build/build.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB="$(dirname "$HERE")"
UPSTREAM=https://github.com/StarKnightt/golden-line
COMMIT=279ad16
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git clone -q "$UPSTREAM" "$WORK/gl"
cd "$WORK/gl"
git checkout -q "$COMMIT"
git apply "$HERE/upstream.patch"                  # the lab groups, ridge and bloom hooks, and the panel import
cp -R "$HERE/src/lab" src/lab                      # the panel and the texture lab
cp "$HERE/vite.textures.config.js" .
npm install --no-audit --no-fund --no-save three@0.187.0 vite@8.4.0 vite-plugin-singlefile@2.3.4 >/dev/null

OUT_DIR="$WORK/ride" npx vite build
OUT_DIR="$WORK/tex" npx vite build --config vite.textures.config.js

# As upstream's tools/publish.mjs does: move the inline module script to the end of <body>, so the loading
# screen shows while the 1.8 MB script is still arriving.
node -e '
const fs = require("fs");
const [from, to] = process.argv.slice(1);
let html = fs.readFileSync(from, "utf8");
if (/<script[^>]+src=/i.test(html)) throw new Error("build is not self-contained");
const open = html.indexOf("<script type=\"module\"");
const close = html.indexOf("</script>", open) + "</script>".length;
const script = html.slice(open, close);
const page = html.slice(0, open) + html.slice(close);
const end = page.lastIndexOf("</body>");
html = page.slice(0, end) + script + "\n" + page.slice(end);
html = html.replace("<!doctype html>", "<!doctype html>\n<!-- Built file: see labs/golden-line/build/. -->");
fs.writeFileSync(to, html);
' "$WORK/ride/index.html" "$LAB/index.html"
mkdir -p "$LAB/textures"
cp "$WORK/tex/lab/textures.html" "$LAB/textures/index.html"
echo "built $LAB/index.html and $LAB/textures/index.html"
