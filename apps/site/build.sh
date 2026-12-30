#!/bin/sh
# Build the Pages directory: the page, its pictures and the app's own fonts.
set -eu
cd "$(dirname "$0")"
out=dist
fonts=../desktop/src/renderer/src/assets/fonts
rm -rf "$out"
mkdir -p "$out/assets"
cp index.html style.css site.js "$out/"
cp assets/* "$fonts"/*.woff2 "$fonts"/*-OFL.txt "$out/assets/"
