#!/usr/bin/env bash
# Exercise an isolated 3D source and portable build. No artifacts are uploaded.
set -euo pipefail
project="$(cd "$(dirname "$0")" && pwd)"
godot="$1"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/source" "$tmp/atrium" "$tmp/update" "$tmp/city" "$tmp/package" "$tmp/out"
# The separate projects package the exact same source for update discovery.
cmp "$project/../godot/src/update_checker.gd" "$project/update_checker.gd"
timeout 40 "$godot" --headless --path "$project" --editor --import
XDG_DATA_HOME="$tmp/source" timeout 30 "$godot" --headless --path "$project" --quit-after 12
XDG_DATA_HOME="$tmp/source" timeout 30 "$godot" --headless --path "$project" --script res://smoke.gd
XDG_DATA_HOME="$tmp/source" timeout 30 "$godot" --headless --path "$project" --script res://smoke.gd -- reopen
XDG_DATA_HOME="$tmp/atrium" timeout 30 "$godot" --headless --path "$project" --script res://smoke_atrium.gd
XDG_DATA_HOME="$tmp/atrium" timeout 30 "$godot" --headless --path "$project" --script res://smoke_atrium.gd -- reopen
XDG_DATA_HOME="$tmp/update" XDG_CONFIG_HOME="$tmp/update" XDG_CACHE_HOME="$tmp/update" timeout 30 "$godot" --headless --path "$project" --script res://smoke_update.gd
# The Infinite City: the same blocks as the Electron edition (shared fixture), a walk, a door, and the way back to the mall.
XDG_DATA_HOME="$tmp/city" timeout 60 "$godot" --headless --path "$project" --script res://smoke_city.gd -- "$project/../../test/fixtures/city/contract.json" | tee "$tmp/city.log"
grep -q "CITY FROM MALL OK" "$tmp/city.log"
grep -q "CITY LAYOUT OK" "$tmp/city.log"
# The season and weather, the stations and the rooms are the Electron edition's (shared fixture), and the scene shows them.
grep -q "CITY AIR OK" "$tmp/city.log"
grep -q "CITY STATIONS OK" "$tmp/city.log"
grep -q "CITY ROOMS OK" "$tmp/city.log"
grep -q "CITY FURNITURE OK" "$tmp/city.log"
grep -q "CITY INSIDE OK" "$tmp/city.log"
timeout 60 "$godot" --headless --path "$project" --export-release "Linux x64 Preview" "$tmp/out/Archive01.x86_64"
test -x "$tmp/out/Archive01.x86_64"
for run in 1 2; do
  (cd "$tmp/out" && XDG_DATA_HOME="$tmp/package" timeout 30 ./Archive01.x86_64 --headless --quit-after 12) >"$tmp/run-$run.log" 2>&1 || { cat "$tmp/run-$run.log"; exit 1; }
  cat "$tmp/run-$run.log"
  if grep -Eq '(SCRIPT )?ERROR:' "$tmp/run-$run.log"; then exit 1; fi
done

if [[ "${2:-}" == "--graphical" ]]; then
  timeout 120 xvfb-run -a -s "-screen 0 1280x800x24" bash "$project/smoke-graphical-linux.sh" "$tmp/out/Archive01.x86_64"
fi
