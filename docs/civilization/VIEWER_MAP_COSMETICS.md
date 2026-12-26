# Explicit viewer cosmetic on the Electron mall map

The approved Twitch community effect remains a temporary local preview. An
additional owner click, Show approved effect on mall map, is required to show
it on the current map display. Approval by itself leaves the map untouched.
The separate click is captured against the current route and exact approved
effect; the next existing scoped observation must verify that same effect and
expiry before the overlay is inserted. No new provider/network poll or model
call is added. Only the fixed light accent, mist and gesture cue are available;
there is no viewer-supplied text, class, HTML, actor movement, real weather,
world/agent state, task, media, OBS output, stream or chat response.

The map layer is a purely local static CSS sibling of the map SVG, behind
essential controls, pointer-events disabled, with a visible "Cosmetic viewer
preview, not real events" label both on the display and in the review panel.
It remains static for reduced-motion preferences. Explicit map application is
one-time for that approved lease; ordinary observations and redraws cannot
restore it. The route epoch covers actual current world, panel, map mode,
room/cursor route, and dispatch state. Stop All clears it before awaiting IPC.
Reset, replacement, close/detach, focus loss, document hidden, session/scope
change and expiry remove it. Existing local observation watchdog removes it
if revocation or verification fails (remote changes can only be known upon the
next successful observation, bounded by the 250 ms last-verification lease
while the renderer is responsive). Stale cleanup only removes its own
element and cannot affect a later display. There is no persistence.

Tests use actual Station DOM + production Twitch controller/normalization
against synthetic provider wire, native consent and clocks, and a disposable
real SQLite Harness. They verify no map change on proposal/approval alone,
exact CSS-only overlay classes, stale/late observation, expiration, reset,
route/blur/Stop All before IPC, world replacement, detach, ignored stale
clear, no opaque arbitrary classes, and byte-equivalent operational row/event
snapshots and SQLite change counts. Existing approval semantics and provider
request counts are unchanged. Native graphical rendering, actual screen
readability and live Twitch are not tested here. No stream or social post was
made. This is an Electron display slice only, not Godot parity.
