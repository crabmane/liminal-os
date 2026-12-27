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

### Second shared physical radio: Enterprise lounge

The existing Godot 3D Enterprise operations annex now has a second physical
radio on its original north table. It reuses the exact checked original
`LOUNGE_RADIO.glb.raw` packed scene already used by the Atrium (682 triangles),
with another instance sharing the immutable mesh resources; the original
table geometry, collider, operations kiosk, navigation and radio recording
remain unchanged. No new recording, internet stream, audio node, station
identity, credential or autoplay has been added. The 88.7 branding remains
fictional. The conventional **Mall directory → Dream Radio here** route
continues to work from any location.

Visit the existing Enterprise operations approach through the City map or
walk there, then approach the visible radio on the front of the north table
and face it. Press plain **F** to open the *same* local player panel; **Back
to Enterprise lounge** returns to the same physical position. The original
Atrium F interaction and its Back label remain intact. The existing explicit
Play/resume, Pause, Stop and volume actions control the single app-owned
player, which can continue while exploring, independently of which radio
opens its panel. Repeated F never starts sound. No new physical interaction
is offered if the pinned prop or signed Enterprise registry is invalid; the
conventional panel remains accessible. Missing/altered recording disables
the existing Play controls in both physical and conventional routes.

A small original passive status label above the Enterprise mount shows only
the real shared player's state (STOPPED, PAUSED, PLAYING OFFLINE or
UNAVAILABLE), refreshed from the actual player through the scene. No
invented metadata, listening statistics or arbitrary source content are
displayed. The label itself does not trigger playback. Foreign camera,
modified F, wrong facing/height/distance, other modal and generated scene
contexts cannot activate the physical routes.

Godot 4.8 source rehearsal checks original tabletop/real collider, exact
mesh bounds and shared mesh resource identity, actual walk from the
existing signed kiosk, unchanged operations F, both physical routes and
conventional controls, actual shared-player/status transitions, hidden and
foreign camera guards, no duplicate radio player, and unchanged note,
layout and traveler storage. Missing or changed asset/audio and registry
fixtures remain explicit checks. Engine-state testing does not establish
hardware audibility or native graphical/device validation.

Exact reviewed source 840a3cab2e99e0872db4ad1578a7d118bd87117f
(tree b6d3744f75915a534f3b855a91201bfea34c355a), detached preservation
fa1bb4a2b2e16e6140cb4e91be89568016374e1e. Author, independent and root
actual physical fixture suite 6/6; original asset 41,792 bytes, SHA256
27864e624ba0007fb900a500c17029bda104a73b69e994cad9ec8ea17e0cd0af unchanged.
Author two clean resource-only runtime packs 1,688,464 bytes, identical SHA256
56dc8fce942c8264403a2f0b98cef701b0658718cfaf0a5aef63c8260088d138,
both mounted; five adjacent hostile fixtures ignored. Actual external
mounted Atrium F + explicit Play, close and walk via signed Enterprise
approach, Enterprise sign PLAYING OFFLINE, F opens identical still-playing
player, explicit Stop changes sign; one player, no profile writes.
Independent two clean packs same size and byte-identical within that
procedure SHA256 9777ebf48069a1e86acbd06fa7c59e94b36b3ac26c67a0c28e7173abde833820;
external mounted smoke passed. Different procedure hashes, no binary
reproducibility, device audibility, native visuals or release claim.

### Local WAV clip editor (Electron · session only)

Open **Comfort and display → Dream Radio → Local WAV clip editor** from
Station desktop or use Station Finder's ordinary Dream Radio settings route.
Choose one local WAV you own or have permission to edit. The editor accepts
only canonical little-endian RIFF PCM16 mono/stereo WAV, 8–48 kHz, up to
4 MiB, with exactly the standard 16-byte `fmt ` and `data` chunks; compressed,
extensible, metadata-bearing or malformed WAVs are refused. Other audio
formats remain available through ordinary local playback where supported.

The editor displays actual sample rate, channels, frame count and duration.
Enter the zero-based first frame and exclusive end frame of a smaller,
nonempty interval. **Review WAV trim** renders the exact selected PCM bytes
into a new canonical in-memory WAV and shows the frame interval, duration,
byte count and current station. **Add trimmed copy to station** consumes
that review once and adds a neutral `liminal-local-clip.wav` file to the
existing radio queue. The original file and earlier tracks remain intact.
Adding a clip does not start or interrupt audio; the normal existing
queue advances as usual, and explicit station Play controls playback.
**Clear clip editor** cancels the pending selection. If the station, world
or settings selection changes, or Stop/Resume invalidates that view,
choose and review again. One unsettled local read at a time, sixteen
generated clips and 32 MiB across stations per session are bounded;
ordinary local-file queues are not changed by this generated-copy limit.

There is no file save/export, microphone, codec conversion, external stream,
model, provider or network access. Original file names and metadata are not
copied into the clip. The session queue, including clips, clears when the
app quits. This is one bounded local editing operation, not a multitrack
audio workstation, a recording studio, or persistent media library.
Mounted source checks use actual inert PCM bytes, File/Blob objects and a
mocked Audio seam; native sound output and Godot parity remain unverified.
