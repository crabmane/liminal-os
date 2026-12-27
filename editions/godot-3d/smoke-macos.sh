#!/usr/bin/env bash
# Build and start the standalone preview using pinned official macOS inputs.
set -euo pipefail
project="$(cd "$(dirname "$0")" && pwd)"
release=4.8-stable
base="https://github.com/godotengine/godot-builds/releases/download/$release"
[[ "$(uname -s)" == Darwin ]]
arch="$(uname -m)"
case "$arch" in
  arm64) editor_sha=3df1db4f3b3ecfaf9d759166e3129881a3cf88e3c2ad9190cbd6d7831c42826aa13aa468e71d83c27368c6fabd0f5689b6902ce3ce350e60a04ac081ae8991b5 ;;
  x86_64) editor_sha=17bfb243272f764d2b29e3748f102ea9a4115b8f2dd40d88b951415b996d158b70dd79f9df3236bab06084ae06123e5374b098a4f84e6b070904f17c9e9eb5f8 ;;
  *) echo "Unsupported host architecture: $arch" >&2; exit 1 ;;
esac
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
export HOME="$scratch/home"
templates="$HOME/Library/Application Support/Godot/export_templates/4.8.stable"
mkdir -p "$templates" "$scratch/project" "$scratch/output"
cp -R "$project/." "$scratch/project/"
cd "$scratch"
editor="Godot_v${release}_macos.$arch.zip"
template="Godot_v${release}_export_templates.tpz"
curl --fail --location --retry 2 --max-time 180 -o "$editor" "$base/$editor"
curl --fail --location --retry 2 --max-time 360 -o "$template" "$base/$template"
printf '%s  %s\n' "$editor_sha" "$editor" \
  '1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307' "$template" \
  | shasum -a 512 -c
ditto -x -k "$editor" "$scratch/editor"
unzip -p "$template" templates/macos.zip > "$templates/macos.zip"
apps=("$scratch/editor/"*.app)
[[ ${#apps[@]} -eq 1 && -d "${apps[0]}" ]]
engine="${apps[0]}/Contents/MacOS/Godot"
"$engine" --headless --path "$scratch/project" --editor --import
"$engine" --headless --path "$scratch/project" --export-release "macOS Universal Preview" "$scratch/output/Archive01.zip"
ditto -x -k "$scratch/output/Archive01.zip" "$scratch/output"
apps=("$scratch/output/"*.app)
[[ ${#apps[@]} -eq 1 && -d "${apps[0]}" ]]
app="${apps[0]}"
executable="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")"
binary="$app/Contents/MacOS/$executable"
lipo "$binary" -verify_arch x86_64 arm64
for attempt in 1 2; do
  /usr/bin/arch "-$arch" "$binary" --headless --quit-after 12 > "$scratch/run-$attempt.log" 2>&1
  cat "$scratch/run-$attempt.log"
  grep -Fq 'Godot Engine' "$scratch/run-$attempt.log"
  if grep -Fq 'ERROR:' "$scratch/run-$attempt.log"; then exit 1; fi
done
python3 "$project/smoke-package-boundary.py" "$binary"
[[ -z "$(find "$HOME" -name archive-preview-v1.txt -print -quit)" ]]
printf 'macOS %s: Universal 3D preview launched twice headlessly; no notebook written.\n' "$arch"
