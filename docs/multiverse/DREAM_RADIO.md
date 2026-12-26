# Dream Radio 88.7 (Godot 2D offline demo)

Open **DREAM RADIO 88.7** in the World Directory. This is a fictional
Bossa Nova-inspired dial, not a real broadcast or a Spotify connection.
The included original instrumental, *Skylight at 88.7*, is an approximately
16.55-second nylon-pluck-style loop. It ships under the repository license;
all synthesized samples and authored notes come from
`editions/godot/generate-dream-radio.py` (Python standard library only).
No external recordings, songs, samples, or music-provider services are used.

The user explicitly presses Play / resume, Pause or Stop; the global player
uses a quiet default volume and initial stopped state (the zero slider value uses practical attenuation of −80 dB, not a true hard mute). The loop continues
across application panels until stopped or app exit. A stop shortcut appears
in the World Directory if playback is active or paused. No playback preferences
are retained on restart. The single fixed packaged resource is the only source:
no arbitrary file intake, network streaming, credentials, or file paths.

Regenerate: `python editions/godot/generate-dream-radio.py`.
After importing the Godot project, run
`godot --headless --path editions/godot --script tests/dream_radio.gd -- --hr-smoke`.
The test opens the actual Station World Directory and exercises its controls,
one player across panel changes, and unchanged disposable profile bytes. It
verifies Godot playback state, not physical-device audio
or a real station or native device compatibility. Custom recordings and Electron parity remain separate.

The fixed source is stored as `data/radio/skylight-at-887.wav.raw`, not an
editor-imported resource. Runtime checks its exact 729,976-byte length and
SHA-256 before decoding known original bytes. No caller can select this path.
Missing, altered or invalid packaged bytes leave the station unavailable and
disable Play. All four existing export presets explicitly include the raw file
and exclude the test harness. The trusted source checkout/package is not a
sandbox against arbitrary hostile local filesystem modifications.

Run `python editions/godot/tests/dream_radio_invalid_smoke.py /path/to/godot`
for fresh source without an import cache, missing asset and same-size tampering.

## Godot 3D
The Mall Directory offers **Dream Radio here** with one app-owned offline player. The 2D and 3D raw recordings and loaders are byte-identical. Each running desktop owns its own session; this is not a shared cross-process playback service. The clean 3D distribution driver copies only the reviewed fixed raw source after exact length, digest and regular-file checks against both editions. Independent real engine fresh/missing/tamper, keyboard, city/overview/CORE, 15 packing tests and clean-copy exported PCK playback passed. Native physical output and Windows/macOS packaged playback remain unverified.

The original tabletop receiver now rests on the existing Atrium west bench. Approach its visible front, face it and press F to open the same player panel (never autoplay). Conventional Mall Directory remains available; existing bench/collision, other tool routes and saved profile bytes are unchanged. Five physical/fallback cases, 16 distribution tests and all three same-import resource packs externally mounted passed. Independent pack SHA-256 5a2491eb5b1b927c82aaf0f1bfa78af80700b4cbd0d3c9b2f7b1d39a063e9ec9. Native rendered screenshots and real sound outputs remain open.

## Electron desktop parity

Open the Station desktop, then **Dream Radio 88.7**. Electron uses one
device-local renderer player across views. Only Play / resume loads the
fixed inline original recording; playback is initially stopped and controls
do not persist volume or issue IPC calls. Pause and Stop cancel pending starts.
Volume zero in Electron is zero browser media gain. Detached, stale-world and inert controls do not
operate the active player. No external media request is made: the existing
default-deny content policy allows only inline `data:` media, not HTTP, HTTPS
or file media. All bytes come from the static reviewed module.

Regenerate the inline source after the Godot original is generated with
`node scripts/generate-electron-radio.js`; the generator refuses mismatched
bytes; append `--check` for a non-mutating exact generated-source verification. No packaging extension gate is widened: the static module uses the
existing app-owned MJS inclusion. Linux x64 portable package checksums were
verified after archive extraction against the exact decoded Godot SHA.
The Station DOM regression uses an injected browser media player; native-device
audibility, actual browser media decoding, and physical Windows/macOS audio
remain unverified.

The existing Infinite Mall district console also opens the same Electron player, without autoplay. A legacy map completeness test caught the initial launcher-only route; the actual district route and old navigation tests now pass without changing their gate. This is a source route, not a new physical Electron radio model.
