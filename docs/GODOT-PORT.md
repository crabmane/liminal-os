# LIMINAL OS Godot port

Godot is a separate application in editions/godot. Electron and its existing profiles remain intact. A passing Godot preview does not establish feature parity or migration compatibility.

## What runs now

The native Godot scene has twelve selectable districts using the original layout and service data, switchable map layers, transit arrivals, an isometric local floor with room hotspots and collision-aware movement, and four expansion gates with simplified block previews and saved bay names. The Archive stores notes in its own local profile. Arcade QA previews and runs a real link check on a bundled fixture and saves a receipt; the fixture is not a live AI run. The clock follows your device and the map supports automatic or fixed lighting.

Command Mode and the Industrial workflows panel now include a native offline task board. Queue a built-in operation, assign one of the three labelled crew roles, and optionally require an earlier task to finish first. The board shows queued, completed and cancelled tasks and records real actions in a local event log. The approval binds the operation to the exact note contents or bundled fixture, rejects changed inputs and cannot be reused after completion. The current recipes are counting words in one selected Archive note and the bundled Arcade QA check. They use no model and are not autonomous.

June, Kit, and Moss have distinct pixel portraits and an optional native Crew Chat panel (Residential district or Command Mode). Install a local model in Ollama yourself and [disable Ollama cloud features](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Enter that exact local model name, preview the current message and the role instructions, then approve one reply. Only that text is sent to the daemon at `127.0.0.1:11434`. No files, automatic history, credentials, generic endpoints, cloud fallback, or executable model tools. Cloud routing must be disabled in the daemon; Godot cannot enforce its external traffic policy. Replies are text only, with up to five turns saved per crew member locally; you can clear them. Closing or cancelling the request does not guarantee Ollama immediately stops computing.

The preview never opens an Electron profile or workspace or launches a subprocess. Outside explicit Crew Chat it makes no model or network request. The source scene smoke covers all 132 directed district routes, an open and blocked floor route, time phases, rejection of an incorrect approval fingerprint, and local persistence. A separate loopback protocol smoke uses a local test server, not a real model.

## Build

Install the standard Godot 4.8 stable editor and matching official export templates. Import editions/godot/project.godot and press F5 to run the main scene. From the repo root:

    godot --headless --path editions/godot --editor --import
    godot --headless --path editions/godot -- --smoke

On macOS, invoke the editor CLI at Godot.app/Contents/MacOS/Godot. Create the output directory first, then choose Project → Export or use absolute paths:

    godot --headless --path editions/godot --export-release "macOS" /ABSOLUTE/OUTPUT/LIMINAL-OS-Godot-macos.zip
    godot --headless --path editions/godot --export-release "Windows x64" /ABSOLUTE/OUTPUT/LiminalOS.exe
    godot --headless --path editions/godot --export-release "Linux x64" /ABSOLUTE/OUTPUT/LiminalOS.x86_64
    godot --headless --path editions/godot --export-release "Linux ARM64" /ABSOLUTE/OUTPUT/LiminalOS.arm64

CI pins SHA-512 hashes for editor and templates, runs the source scene smoke, then exports Windows x64, Linux x64/ARM64 and macOS Universal 2. Each packaged smoke job launches the exported binary on its target OS; both Mac jobs also verify that the executable contains both Intel and Apple Silicon slices. Headless smoke does not establish native interactive graphics or performance. Linux ARM64 CI is not a physical Raspberry Pi test. CI attaches short-lived preview ZIPs and SHA-256 hashes, not releases. Use only artifacts from a run passing the relevant platform's packaged smoke job.

macOS preview signing is ad hoc, not Developer ID signing or notarization. Gatekeeper may block downloaded previews; running the source in a trusted Godot editor is the preferred preview path. Do not disable Gatekeeper. Windows previews are unsigned. See [Godot's macOS export guide](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_macos.html).

## Electron baseline and Godot parity gates

This is a migration checklist, not a list of features already ported.

| Area | Required acceptance |
| --- | --- |
| World and display | Twelve districts, layered overview, rail, walkable local floor, expansion gates, saved bays and layout; live clock, fixed/automatic light, motion/effects, scale and sound; keyboard and mouse. |
| Fiction and simulation | Needs, jobs, factions, optional Platform 13 case/outcomes, crew routines, research adoption and rollback; none can start or alter a real task. |
| Sample and team workflows | Approval-gated checks, stale and ambiguous choice, receipt and patch export, bounded scheduling, dependencies, recovery, Staff, Academy, and a scratch Git handoff that leaves originals unchanged. |
| Agent workbench | Projects, jobs, event log, dependencies, task board, providers, approvals, memory history, workflow builder, engineering checks and genuine avatar activity. Scripted mode remains labeled non-AI. |
| Integrations | Scoped plugins, MCP, session import, worker enrollment/revocation, world and receipt exports, Studio and Multiverse capabilities where actually implemented. Roadmap items are not integrations. |
| Persistence and deployment | Isolated profiles, restart and error recovery, import/export, backup validation, migration on disposable copies, accessibility and physical platform checks. Never open a live Electron database directly from the preview. |

Keep project access and dispatch behind narrow typed operations; do not expose generic process execution, shell, network or arbitrary file access. Bind approvals to the exact action, test cancellation and default-deny scopes, keep model credentials out of saves/exports, and leave optional endpoints off until enabled. Use isolated fixtures for smoke tests without depending on user workspaces or provider accounts. Validate the interactive app on physical Apple Silicon and Intel before claiming device support; headless CI cannot prove interactive quality or Gatekeeper behavior.
