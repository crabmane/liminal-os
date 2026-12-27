# Aesthetic Engine · built-in presets
Open **Comfort and display → Aesthetic Engine**. Rain Archive uses a quiet blue-gray palette. Midnight Ballroom uses warm wood and low amber light. All six alternate palettes recolor the station chrome and map surroundings; existing status wording, queue/running cyan, and Stop treatment remain unchanged. Select Classic station to restore the previous look, including an approved plugin theme if one is active. Presets leave motion, time-of-day lighting, effects, zoom, sound and agent permissions unchanged. They persist via the existing device-wide display profile.

The appearance selector does not import assets, execute extensions, change audio or change native rendering engines. The separate Godot 2D Dream Radio slice is documented below. This is a graphics foundation slice, not a complete cinematic or radio release.

## Incremental roadmap and evidence
Phase 1 is a limited, verified Electron source slice: fixed registry, persistent device-level selection and reversible default. This does not change project data or live task state. Other preset families beyond the six listed below, scoped inheritance, data-only pack validation, preview/undo, Godot parity, environment geometry/lighting and cross-edition radio native validation remain separate acceptance gates. The fixed original 88.7 demo source is documented and packaged across all three source editions; no station is advertised as playable without an authorized source.
Phase 2–7 remain open. Keep accessibility/security controls independent of decorative assets; native contrast, packaged keyboard navigation and low-resource measurements are release gates, not implied by DOM tests.

### After Closing directory landmark
The Electron map's existing non-interactive directory kiosk now uses muted ivory, brass and jade canopy materials, recessed displays and sparse tile reflections. The same blocked footprint and static scene cache are retained; decorations are inert and hidden from accessibility navigation. Low effects hides the reflections. Source DOM tests check the landmark and tile interaction; native screenshots, actual graphics performance and AAA quality remain unverified.

### Additional Phase 1/2 presets
The same device-wide, reversible selector now includes four additional dark UI
palettes: Bossa Nova Lounge (olive and aged brass), Frutiger Aero (blue-green glass),
Corporate Dystopia (institutional slate and muted mint), and Minimalist Productivity
(graphite and silver). They do not represent new architecture, world materials or audio.
An active built-in takes precedence over an approved plugin palette; returning to Classic
restores that plugin palette. Existing stop controls, queue/running cyan, and status wording remain unchanged.

Source tests compare the foreground, secondary text, accent, green, fixed queue/running cyan and control-edge
palette tokens against all declared backdrop swatches using the 4.5:1 text and 3:1 edge
thresholds (see [WCAG 2.2 SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)
and [SC 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)).
This tests defined palette pairs, not whole-app WCAG conformity. Live native
composition, themed panel screenshots and packaged high-contrast mode remain open.

See [Aesthetic expansion status](AESTHETIC_STATUS.json) for explicit narrow acceptance gates and remaining native requirements. This supplemental manifest does not replace or inflate the unified civilization gate count.

### Offline 88.7
[Dream Radio](multiverse/DREAM_RADIO.md) plays only the fixed original authored instrumental loop, with explicit play/pause/stop and volume, one station-owned player and no autoplay. Validation includes no-import copies, unavailable and same-size-altered recording refusal, actual Station controls, unchanged mall/city/calculator/time history regressions and external mounted Linux PCK playback state. It adds no authorized user file intake, remote stream, account, or physical-device audio claim.

### District overrides (device-wide)
Under **Comfort and display → District aesthetic overrides**, choose one of the
twelve built-in districts, choose a fixed preset, and select **Save district
aesthetic**. Select **Clear district override** (or save *Inherit global aesthetic*)
to remove that single rule. An explicit Classic override is distinct from
inheritance: Classic restores the existing approved plugin palette even when a
different global preset is set. No effect on agent work, permissions or world data.

The selected colony directory district determines the visible chrome; navigating
into a mapped local room follows its directory district. The generated passage
uses Backrooms and Crew Neighborhood uses Residential; an unmapped room inherits
the global display choice. Overrides persist in the existing device display
profile and apply across this computer's worlds, not independently saved worlds.
There is no wildcard district, user path, arbitrary CSS or custom script. The
scope is UI palette only, not world materials. Source tests exercise actual
directory selection, storefront entry, clearing a rule, and persisted profile
reload. Native per-world appearance, screenshot and performance checks remain open.

District changes require a current mounted Settings panel. Detached controls
and temporarily inert redraws cannot send a change; duplicate pending rule
changes are blocked, and an older asynchronous save response cannot repaint a
newer explicitly saved palette. Tests exercise these guards through the Station
DOM bridge, before verifying that the current Clear button still works.

If a display write fails, the latest request reads the actual saved display
profile again and restores confirmed controls. An earlier successful write is
therefore not lost because a newer attempted change failed. If that read also
fails, the panel explicitly marks its last-known controls and district rule as
unconfirmed; reopening Settings or making a successful change confirms them.
Older write replies and superseded reads cannot replace a newer confirmed choice.

Known control display limitation: a late failure for an older global comfort input may leave that old input visually selected after a different newer success; the applied and saved preferences remain correct. Reopening Comfort restores the indicators. Native control rendering and complete accessibility tests remain open.

### Portable appearance profile
Use **Export appearance text** to copy the saved, canonical JSON (schema 1).
Paste the exact export in another installation of this version, then select
**Preview appearance text**. The preview lists every district's effective preset
and whether it inherits. Nothing is saved until the owner checks the replacement
confirmation and selects **Apply reviewed appearance**. Apply replaces only
the global aesthetic and all district overrides with one atomic display-profile
write. Omitted districts inherit; an explicit Classic remains a fixed override.
Other settings, history, projects, sound, agent privileges and data are not
copied or replaced.

The format is intentionally narrow: exact exported key order and indentation,
up to 4096 bytes, only fixed preset and district IDs, no extra fields, and no
duplicate keys. CRLF line endings and outer whitespace are accepted within the
size limit. Edited text, another display change, a detached Settings panel, or
a newer preview requires a fresh review. Validation runs in the main process
both at preview (read-only) and apply. This is portable plain text, not a
theme archive, package, executable plugin, custom CSS or asset importer.

### Named appearance library
In **Comfort and display → Named appearance library**, give the currently
saved appearance a label and select **Save current appearance snapshot**.
Labels contain 1–48 ASCII letters/numbers, with optional spaces, dots,
dashes or underscores (no leading/trailing spaces); case-insensitive duplicates
are rejected instead of overwritten. A device stores at most 32 snapshots.
Each stores the exact canonical appearance text only, not sound, motion,
permissions, projects, assets, or other settings.

Choose a snapshot, select **Review named appearance**, and read its global and
all twelve effective district palettes. Review is read-only. Check the explicit
confirmation and choose the named Apply, Rename or Remove action. Rename binds
the entered new label to that confirmation; Apply changes only the live
appearance; Remove and Rename leave the live appearance unchanged. A removed,
renamed, changed or detached selection cannot authorize another mutation. A
failed save reconciles the saved display profile rather than silently claiming
success, and requires another review. The same device-local display file is
written atomically using the existing display IPC; no arbitrary path or script
is accepted. Invalid, duplicate, over-limit or noncanonical library records in
a damaged stored profile are dropped as a library, preserving other valid
display preferences. This is a local catalogue, not a downloadable asset store.

Every latest successful display response also reconciles the complete active
preference controls and named library. A newer lighting response, for example,
can include a completed rename whose original reply is still delayed. A still
valid selected label is retained; a disappeared label leaves an explicit empty
selection. Delayed replies cannot restore obsolete labels or stale palettes.

## Afterglow Theme Library (Electron, palette-only)

Open Station Desktop → Plugin Store. Review **Afterglow Theme Library** and
its exact catalog fingerprint, then install the data-only pack. It requests
no permissions and contains no tools, code, network access or external assets.
With the pack enabled, choose Vintage Hotel, Retro Computing, Dark Urban
Fantasy, Japanese City Pop or Dreamcore in Colour theme. Use Classic station
in Comfort and display to see the selected palette; an active fixed global or
district aesthetic retains precedence without erasing the plugin choice.

These are nine-token colour palettes, not new geometry, 3D scenes, lighting,
assets, sound or native Godot themes. Default colours, disabling/removing the
pack, or the existing plugin rollback controls are available through the Store.
Text/status token contrast across the three palette surfaces is at least 4.5:1;
border pairs at least 3:1. Primary and Stop retain the existing control styles.
These measured token pairs are not a complete application accessibility audit.
