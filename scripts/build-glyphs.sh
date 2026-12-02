#!/usr/bin/env bash
# Builds dist/fonts/<Font Name>/<start>-<end>.pbf from the TTFs in fonts/.
# Needs: cargo install build_pbf_glyphs
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist/fonts
build_pbf_glyphs fonts dist/fonts
# The tool names folders after the file (Nunito-BoldItalic); the style asks for
# the display names with spaces.
mv dist/fonts/Nunito-Black "dist/fonts/Nunito Black"
mv dist/fonts/Nunito-Bold "dist/fonts/Nunito Bold"
mv dist/fonts/Nunito-BoldItalic "dist/fonts/Nunito Bold Italic"
cp fonts/OFL.txt dist/fonts/OFL.txt
ls dist/fonts
