#!/bin/sh
# Build the Pages directory: the page, its pictures and its fonts.
set -eu
cd "$(dirname "$0")"
out=dist
rm -rf "$out"
mkdir -p "$out/assets"
cp index.html style.css site.js "$out/"
cp assets/* "$out/assets/"
