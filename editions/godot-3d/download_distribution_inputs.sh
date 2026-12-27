#!/usr/bin/env bash
# Official pinned downloads only; no publication or installation.
set -euo pipefail
cd "$1"
release=4.8-stable
base="https://github.com/godotengine/godot-builds/releases/download/$release"
editor="Godot_v${release}_linux.x86_64.zip"
templates="Godot_v${release}_export_templates.tpz"
curl --fail --location --retry 3 --max-time 360 -o "$editor" "$base/$editor"
curl --fail --location --retry 3 --max-time 360 -o "$templates" "$base/$templates"
printf '%s  %s\n' \
  '3b56f9fe8f0ea24c9af9ed820d6f7897664aef4aa0fba5fa8cfc2ed6022782bba1a7a1ca69b940e680b0e942b3e154c651db1609c9eb9c96f31f2fad8352193b' "$editor" \
  '1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307' "$templates" \
  | sha512sum --check --strict
unzip -p "$editor" "Godot_v${release}_linux.x86_64" > godot-3d-editor
chmod +x godot-3d-editor
./godot-3d-editor --version
