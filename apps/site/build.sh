#!/bin/sh
# Build the Pages directory with the same artwork and screenshots as the app and README.
set -eu
cd "$(dirname "$0")"
out=dist
desktop=../desktop/src/renderer/src/assets
mkdir -p "$out/assets"
cp index.html style.css site.js "$out/"
cp assets/icon.png assets/social-preview.png "$desktop/forest.png" "$out/assets/"
cp "$desktop"/fonts/*.woff2 "$desktop"/fonts/*-OFL.txt "$out/assets/"
cp ../../docs/screenshots/*.png "$out/assets/"
