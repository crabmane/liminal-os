#!/usr/bin/env bash
# Run only inside a disposable X11 server with an isolated profile.
set -Eeuo pipefail
stage="setup"
trap 'printf "Graphical Archive failed at %s (line %s; regions=%s, colors=%s, delta=%s)\n" "$stage" "$LINENO" "${regions:-unset}" "${colors:-unset}" "${delta:-unset}" >&2' ERR
app="$(realpath "$1")"
phase="${2:-}"
if [[ "$phase" == "--restart" ]]; then
  tmp="$3"
else
  tmp="$(mktemp -d)"
fi
pid=""
cleanup() {
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  if [[ -s "$tmp/app.log" ]]; then cat "$tmp/app.log"; fi
  if [[ "$phase" != "--restart" ]]; then rm -rf -- "$tmp"; fi
}
trap cleanup EXIT
export XDG_DATA_HOME="$tmp/profile"
export LIBGL_ALWAYS_SOFTWARE=1
mkdir -p "$XDG_DATA_HOME"
state="$XDG_DATA_HOME/liminal-os-3d-preview/archive-rehearsal.state"
await_state() {
  for ((attempt=0; attempt<30; attempt++)); do
    kill -0 "$pid"
    if [[ -f "$state" ]] && grep -Fxq "$1" "$state"; then return 0; fi
    sleep 0.2
  done
  printf 'Expected UI state: %s; observed: ' "$1" >&2
  if [[ -f "$state" ]]; then cat "$state" >&2; else printf 'missing\n' >&2; fi
  return 1
}
launch() {
  rm -f -- "$state"
  # Hosted X11 has no sound device; this rehearsal checks graphics and input only.
  "$app" --display-driver x11 --audio-driver Dummy --resolution 960x600 -- --archive-rehearsal >"$tmp/app.log" 2>&1 &
  pid=$!

  window=""
  for ((attempt=0; attempt<100; attempt++)); do
    kill -0 "$pid"
    if window="$(xdotool search --onlyvisible --pid "$pid" --name 'LIMINAL OS 3D Archive Preview' 2>/dev/null)"; then break; fi
    sleep 0.2
  done
  [[ "$window" =~ ^[0-9]+$ ]]
  xdotool windowfocus --sync "$window"
  await_state "city_registry true true"
}
capture() {
  timeout 10 import -window "$window" -depth 8 "$1"
  [[ "$(identify -format '%wx%h' "$1")" == '960x600' ]]
}
pixel_delta() {
  convert "$1" "$2" -alpha off -compose difference -composite -crop 420x180+25+90 +repage -colorspace gray -threshold 7% -format '%[fx:round(mean*w*h)]' info:
}
# Count the notebook-only mint boundary, independent of the camera and scene.
notebook_pixels() {
  convert "$1" -alpha off -crop 440x240+20+60 +repage -fuzz 3% -fill black +opaque '#31f5bd' -fill white -opaque '#31f5bd' -colorspace gray -format '%[fx:round(mean*w*h)]' info:
}
open_notebook() {
  if [[ "${1:-}" == "--after-close" ]]; then
    # The previous step verified this actual closed frame and launcher focus.
    # A new launch below still has to render the full room before opening.
    cp -- "$tmp/closed.png" "$tmp/world.png"
  else
    prepare_room_frame
  fi
  (( $(notebook_pixels "$tmp/world.png") == 0 ))
  xdotool key --clearmodifiers Return
  await_state "open true true"
  # The notebook changes the upper-left region; ignore the flashing text cursor.
  delta=0
  for ((attempt=0; attempt<20; attempt++)); do
    capture "$tmp/notebook.png"
    delta="$(pixel_delta "$tmp/world.png" "$tmp/notebook.png")"
    if (( delta >= 1000 && $(notebook_pixels "$tmp/notebook.png") >= 100 )); then break; fi
    sleep 0.2
  done
  (( delta >= 1000 && $(notebook_pixels "$tmp/notebook.png") >= 100 ))
}
# Count flat areas of at least 1000 pixels in a crop below all HUD controls.
# The ambient-lit room shows five (floor, shelves, shelf levels and two wall
# shades). The engine boot splash shows two and a blank frame one, although the
# splash logo has far more distinct colors than the room.
room_regions() {
  convert "$1" -alpha off -crop 880x270+40+300 +repage -format '%c' histogram:info:- | awk '$1 + 0 >= 1000 { n++ } END { print n + 0 }'
}
prepare_room_frame() {
  # Wait for the rendered room. The boot splash is on screen first, so a plain
  # color count would accept the splash and never the flat-shaded room.
  for ((attempt=0; attempt<20; attempt++)); do
    capture "$tmp/world.png"
    colors="$(convert "$tmp/world.png" -crop 880x270+40+300 +repage -format '%k' info:)"
    regions="$(room_regions "$tmp/world.png")"
    if (( regions >= 5 )); then break; fi
    sleep 0.2
  done
  (( regions >= 5 ))
  # Capture two settled frames before trying to detect the notebook.
  for ((attempt=0; attempt<20; attempt++)); do
    capture "$tmp/stable.png"
    if (( $(pixel_delta "$tmp/world.png" "$tmp/stable.png") < 1000 )); then break; fi
    mv -- "$tmp/stable.png" "$tmp/world.png"
    sleep 0.2
  done
  (( attempt < 20 ))
  mv -- "$tmp/stable.png" "$tmp/world.png"
}
saved="$XDG_DATA_HOME/liminal-os-3d-preview/archive-preview-v1.txt"
note='Archived using packaged X11 input.'
draft_suffix=' Draft survived closing.'
verify_save() {
  for ((attempt=0; attempt<30; attempt++)); do
    kill -0 "$pid"
    if [[ -f "$saved" ]] && printf '%s' "$1" | cmp -s - "$saved"; then return 0; fi
    sleep 0.2
  done
  printf 'Archive save did not match the expected bytes.\n' >&2
  return 1
}

if [[ "$phase" == "--restart" ]]; then
  # New display, fresh app process, and precisely the same disposable profile.
  stage="relaunch and reopen saved draft"
  launch
  open_notebook
  suffix=' Reopened after restart.'
  xdotool key --clearmodifiers ctrl+End
  xdotool type --clearmodifiers --delay 20 "$suffix"
  xdotool key --clearmodifiers ctrl+s
  verify_save "$note$draft_suffix$suffix"
  kill -0 "$pid"
  if grep -Eq '(SCRIPT )?ERROR:' "$tmp/app.log"; then exit 1; fi
  printf 'Packaged X11 Archive restart: prior text loaded, and Ctrl+S saved the appended text exactly.\n'
  exit 0
fi

stage="first open"
launch
open_notebook
xdotool type --clearmodifiers --delay 20 "$note"
# Close with keyboard without saving; reopening must retain the session draft.
stage="close unsaved draft"
# Escape closes from the text editor itself; Tab and Enter still drive Save.
capture "$tmp/typed.png"
(( $(notebook_pixels "$tmp/typed.png") >= 100 ))
xdotool key --clearmodifiers Escape
[[ ! -e "$saved" ]]
# Capture the closed panel before reopening. A queued Close event is not proof.
stage="confirm notebook closed"
await_state "closed true true"
for ((attempt=0; attempt<20; attempt++)); do
  capture "$tmp/closed.png"
  delta="$(pixel_delta "$tmp/world.png" "$tmp/closed.png")"
  closed_vs_open="$(pixel_delta "$tmp/typed.png" "$tmp/closed.png")"
  if (( $(notebook_pixels "$tmp/closed.png") == 0 && closed_vs_open >= 1000 )); then break; fi
  sleep 0.2
done
printf 'Archive close pixels: closed-vs-world=%s closed-vs-open=%s same-frame-control=%s.\n' "$delta" "$closed_vs_open" "$(pixel_delta "$tmp/closed.png" "$tmp/closed.png")"
(( $(notebook_pixels "$tmp/closed.png") == 0 && closed_vs_open >= 1000 ))
printf 'Archive close verified: notebook boundary removed and launcher focus restored.\n'
stage="reopen unsaved draft"
open_notebook --after-close
stage="append and save draft"
xdotool key --clearmodifiers ctrl+End
xdotool type --clearmodifiers --delay 20 "$draft_suffix"
note+="$draft_suffix"
xdotool key --clearmodifiers --delay 150 Tab Return
verify_save "$note"
kill -0 "$pid"
if grep -Eq '(SCRIPT )?ERROR:' "$tmp/app.log"; then exit 1; fi
printf 'Packaged X11 frame: %s room regions (%s colors), %s changed notebook pixels; keyboard save matched exact bytes.\n' "$regions" "$colors" "$delta"

# A real keyboard journey to the new rendered atrium and back. Test the stable
# existing notebook bytes and the window's pixels, not only its status file.
stage="visit atrium"
xdotool key --clearmodifiers Escape
await_state "closed true true"
capture "$tmp/archive-after-save.png"
xdotool key --clearmodifiers --delay 150 Tab Tab Return
await_state "directory true true"
xdotool key --clearmodifiers Return
await_state "atrium true true"
for ((attempt=0; attempt<20; attempt++)); do
  capture "$tmp/atrium.png"
  delta="$(convert "$tmp/archive-after-save.png" "$tmp/atrium.png" -alpha off -compose difference -composite -crop 880x270+40+300 +repage -colorspace gray -threshold 7% -format '%[fx:round(mean*w*h)]' info:)"
  if (( delta >= 5000 && $(room_regions "$tmp/atrium.png") >= 2 )); then break; fi
  sleep 0.2
done
(( delta >= 5000 && $(room_regions "$tmp/atrium.png") >= 2 ))
verify_save "$note"
stage="return from atrium"
xdotool key --clearmodifiers Return
await_state "directory true true"
xdotool key --clearmodifiers --delay 150 Tab Return
await_state "archive true true"
verify_save "$note"
printf 'Packaged X11 atrium: %s changed room pixels, return succeeded, note unchanged.\n' "$delta"

# The separately accessible Crew Quarters directory route must open a real
# rendered room. No imported identity or task presence is asserted here.
stage="visit crew quarters"
cp -- "$tmp/archive-after-save.png" "$tmp/archive-before-quarters.png"
xdotool key --clearmodifiers Return
await_state "directory true true"
xdotool key --clearmodifiers --delay 150 Tab Tab Tab Tab Tab Return
await_state "quarters true true"
for ((attempt=0; attempt<20; attempt++)); do
  capture "$tmp/quarters.png"
  delta="$(convert "$tmp/archive-before-quarters.png" "$tmp/quarters.png" -alpha off -compose difference -composite -crop 880x270+40+300 +repage -colorspace gray -threshold 7% -format '%[fx:round(mean*w*h)]' info:)"
  if (( delta >= 5000 && $(room_regions "$tmp/quarters.png") >= 2 )); then break; fi
  sleep 0.2
done
(( delta >= 5000 && $(room_regions "$tmp/quarters.png") >= 2 ))
verify_save "$note"
stage="inspect empty crew roster"
xdotool key --clearmodifiers Return
await_state "directory true true"
xdotool key --clearmodifiers --delay 150 Tab Tab Tab Tab Tab Tab Return
await_state "roster_empty true true"
for ((attempt=0; attempt<20; attempt++)); do
  capture "$tmp/roster.png"
  delta="$(pixel_delta "$tmp/quarters.png" "$tmp/roster.png")"
  if (( delta >= 1000 )); then break; fi
  sleep 0.2
done
(( delta >= 1000 ))
stage="close crew roster"
xdotool key --clearmodifiers Escape
await_state "roster_closed true true"
for ((attempt=0; attempt<20; attempt++)); do
  capture "$tmp/roster-closed.png"
  delta="$(pixel_delta "$tmp/roster.png" "$tmp/roster-closed.png")"
  if (( delta >= 1000 && $(pixel_delta "$tmp/quarters.png" "$tmp/roster-closed.png") < 1000 )); then break; fi
  sleep 0.2
done
(( delta >= 1000 && $(pixel_delta "$tmp/quarters.png" "$tmp/roster-closed.png") < 1000 ))
stage="return from crew quarters"
xdotool key --clearmodifiers Return
await_state "directory true true"
xdotool key --clearmodifiers --delay 150 Tab Return
await_state "archive true true"
verify_save "$note"
if grep -Eq '(SCRIPT )?ERROR:' "$tmp/app.log"; then exit 1; fi
printf 'Packaged X11 Crew Quarters and empty roster opened and closed on screen; note unchanged.\n'
kill "$pid"
wait "$pid" || true
pid=""
cat "$tmp/app.log"

# Reset X11 keyboard/layout/display state without resetting the saved profile.
timeout 60 xvfb-run -a -s "-screen 0 1280x800x24" bash "$0" "$app" --restart "$tmp"
