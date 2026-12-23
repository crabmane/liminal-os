# LIMINAL OS Godot port

Godot is a separate application in editions/godot. Electron and its existing profiles remain intact. A passing Godot preview does not establish feature parity or migration compatibility.

## What runs now

**HR Department** is available from Residential, Crew Quarters and the AFTERHOURS Operations Floor. Hire under June, Kit or Moss. Each sub-agent has a separate local identity. Enable the desired local actions in Crew Permissions before assigning work. The lead records who the hire reports to. The Godot workbench uses explicit assignments and approvals.

HR protects existing travelers and the three original crew members. Complete or cancel a running reply first. Confirming dismissal closes this hire's queued work, removes any matching worker approval and resets permissions together. Existing notes, completed work and journey history stay available. Former staff count toward the 16 custom crew files. Rehiring the same file keeps local permissions off. See [the HR guide](../HR_START_HERE.md).

**Colony simulation:** Select **Colony simulation** in the Botanical District. Since 21 December 2026 the **Greenhouse** on the mall floor opens the SOMNIA outpost planner instead, by the owner's choice. It is a game layered on June, Kit and Moss: needs, duties, jobs, stock and events. Opening it saves nothing. Start its clock, run the ticks owed since the last save (one every 30 seconds, at most 120 after an absence) and save a job with their own buttons. It never starts or changes real work. Factions, colony chat and custom travelers are not ported from Electron.

**Platform 13 service concourse (proposed, not canon):** Select **12 Hypernet Transit Hub**, then **Service concourse · Platform 13 approach (optional)**. It is a walkable approach behind the hub: an access corridor, a service bend and a platform overlook above a railway void that cannot be entered. The directory lists districts 01 to 12 and the maintenance sign reads `SERVICE ACCESS — PLATFORM 13 →`; both are plain text and need no sound, colour or motion. Walk with the arrow keys or the pointer, read a sign with Enter or the pointer, and leave with Escape, the doorway or **Back to Hypernet Hub**. It starts no case, gives no ticket, needs no train, unlocks nothing and saves nothing. The story still starts only at the ticket booth in the Electron edition's Casebook, which is not ported. Brief and evidence: `docs/multiverse/briefs/001-platform-13-service-concourse.md`.

**Generated wings:** Select **Generated wings** in the Backrooms Sandbox. Since 21 December 2026 the **Passage Gate** on the mall floor opens the Community Catalog instead, by the owner's choice. The screen shows one wing of the open station at a time: a 7 by 7 deck with a gate on each side, its district and its nook. The decks match the Electron edition's for the same place. **Walk north**, **east**, **south** and **west** move one wing; the keyboard stays on the button, so Enter keeps walking. **Return to the Atrium** goes back to the passage hub. Walking saves nothing. Choose Empty, Settee, Fern, CRT terminal or Reading lamp and select **Save wing nook** to furnish a wing; at most 256 nooks are kept. The walkable map, bulk furnishing, buildings, the Crew Neighborhood and other seeds are not ported from Electron.

**Keyboard travel and shared tools:** Press **F6** from the mall floor or another panel to focus the World Directory's traveler picker. **Tab** reaches the available train route, then shared Command Mode, Crew Quarters and Archive. Use **Enter** to select the focused button. The shared tools don't require a train ride, and opening them doesn't activate a task. Press F6 to return to the directory.

**Reduce motion:** Open **Comfort and display**, or choose **Atrium** on the local floor, then toggle **Reduce motion**. The Godot preference is stored locally and defaults to Off for old profiles. On skips intermediate steps along an otherwise valid mall path and keeps the scenery still aboard ETERNAL TRANSIT. Controls, journey timing, arrivals, and task dispatch are unchanged. It is an explicit Godot setting, not an import of Electron's preference or the OS accessibility setting.

**Reading size:** In the same **Comfort and display** panel, pick **100%, 125%, or 150%**. This enlarges headings, explanations, read-only content and status text in Godot. It persists in the Godot profile and recovery copy. Button captions, editable fields, the top-bar clock and map art stay at their standard sizes. This is not Electron's whole-window zoom or an accessibility certification.

See the [Multiverse roadmap](multiverse/ROADMAP.md) and [status](multiverse/DEVELOPMENT_STATUS.md) for the cross-world expansion and its verified scope.

The native Godot scene has twelve selectable districts using the original layout and service data, switchable map layers, transit arrivals, an isometric local floor with room hotspots and collision-aware movement, and four expansion gates with simplified block previews and saved bay names. The Archive stores notes in its own local profile. Arcade QA previews and runs a real link check on a bundled fixture and saves a receipt; the fixture is not a live AI run. The clock follows your device and the map supports automatic or fixed lighting.

Command Mode and the Industrial workflows panel now include a native offline task board. Queue a built-in operation, assign one of the three labelled crew roles, and optionally require an earlier task to finish first. The board shows queued, completed and cancelled tasks and records real actions in a local event log. The approval binds the operation to the exact note contents or bundled fixture, rejects changed inputs and cannot be reused after completion. The current recipes are counting words in one selected Archive note and the bundled Arcade QA check. They use no model and are not autonomous.

June, Kit, and Moss can chat or take a reviewed model task. The provider defaults to Ollama; Claude (Anthropic API) and GPT (OpenAI API) are optional. In **Crew Chat**, select a provider and an exact model ID. For Claude, supply `ANTHROPIC_API_KEY`; for GPT, supply `OPENAI_API_KEY` in the environment used to launch the app or Godot editor. The app does not store keys or request ChatGPT/Claude login credentials. API billing is separate from chat subscriptions. For Ollama, install a local model yourself and [disable daemon cloud features](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). See the [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create) and [OpenAI Chat Completions API](https://developers.openai.com/api/reference/resources/chat) for the provider interfaces.

**Optional LM Studio desktop chat:** Start your own trusted [LM Studio loopback server](https://lmstudio.ai/docs/developer/openai-compat), with a local model, on the default port 1234. Enable **LM Studio local chat** for June, Kit, or Moss in **Crew Permissions** (off by default), then choose it in Crew Chat and preview the exact request. If the server requires authentication, supply `LM_API_TOKEN` in the launcher environment, not in chat. Only the current text and role instructions go to `http://127.0.0.1:1234/v1/chat/completions`; no Archive notes, prior chat, custom crew, Workbench jobs, worker jobs, model downloads, or tools are supported by this adapter. Do not run the server on your network for this feature. The integration test uses a synthetic HTTP fixture, not live LM Studio inference.

1. In **Archive**, you can copy one explicitly selected small UTF-8 project file into a new local note. Inspect the contents first; the original is never changed.
2. In **Command Mode**, queue **Ask a crew member to review an Archive note**, pick a note and crew member, and optionally require a predecessor.
3. Open the task, review the exact message, attached note, endpoint, and model, then approve one request. Cloud providers can receive that text and meter it. Nothing runs on dependency completion alone.
4. Read the saved result. Optionally copy it into a new Archive draft. No implicit original writes, no shell, no network tools or plugin loading, no retry after a restart or cancellation. Clearing a chat does not clear separately recorded tasks or provider-side records.

**Model defaults:** In Crew Chat, select a provider and model and choose **Save this agent’s model default**. Future chat previews prefill it (only supported providers in task previews), but you can override it and must still acknowledge the provider and approve each exact request. Work remains owned by the runtime if a world scene is replaced. The desktop core runs while its app process lives; the one-shot worker below is separate, and there is no background daemon.

**Run one approved task without the desktop:** On a model task preview, use **Save one approval for headless worker**. It saves the approved text locally for ten minutes and makes no request. Close the desktop. In a packaged app, open a terminal in the app's own folder and enter the line the task page shows, for example on Linux:

    "./LiminalOS.x86_64" --headless -- --worker-once

On Windows it is `.\LiminalOS.exe --headless -- --worker-once`, and the terminal there does not wait for the app. The page has a button that copies the line; paste it before you close the app, because on some systems the copy is gone once the app is closed. Keep the terminal open until the worker has ended. An answer can take two minutes; open the app again to see it, and if it is read-only or still shows the task as running, close it and open it later. If that does not pass, the worker was cut off and left a writer lock: with every LIMINAL OS instance and worker closed, delete the folder `colony-v1.json.writer` beside the profile. From the repository:

    godot --headless --path editions/godot --script res://src/worker_once.gd -- --worker-once

Use the same OS account/profile and the chosen provider's normal environment variables. The preview can set the earliest start to now or after 1, 2, or 5 minutes. An early invocation sends nothing and leaves the approval intact; add `--wait-until-due` after `--worker-once` to let this explicitly started process wait for the selected window. It holds the profile's writer lock while waiting. Nothing launches the worker automatically. The command attempts exactly one approval, consumes it before any request, saves the receipt, and exits. It does not start a listener, retry unobserved actions, or keep processing other tasks. Reopen Command Mode to see the result. To undo a staged approval before running, choose **Revoke worker approval** on the task. The desktop pause control also revokes it.

To request a stop from a second terminal while a headless worker is waiting or active:

    godot --headless --path editions/godot --script res://src/worker_once.gd -- --worker-stop

A packaged app takes `--worker-stop` the same way, in place of `--worker-once`.

This targets only the worker associated with the current local profile lease, not the desktop or a future worker. It revokes a waiting approval or cancels LIMINAL OS's in-flight HTTP request. A remote model provider may still finish or bill a request it already received. The stop path has no network listener and does not grant the second process permission to write the profile.

The app only sends requests to the fixed endpoints (Ollama and LM Studio loopback and the two vendor HTTPS APIs), does not follow redirects, and does not send prior chat or read any additional files for the model. Approval is bound to the reviewed endpoint and exact request body. The provider may retain data or continue billing after client-side cancellation; do not attach keys or sensitive work unless you intend to share it. Native fixture tests check provider schemas and response rejection, selected text import, and an actual loopback HTTP task lifecycle using a fake daemon. They do not establish authenticated Claude/GPT inference or real Ollama inference.

**Usage limits:** In **Command Mode → Usage and request limits**, set a local per-provider daily limit (UTC). Defaults are 10 attempts each for Claude, GPT, and LM Studio and 50 for Ollama. An attempt is reserved and saved before a request is issued; no paid call is retried automatically. If a provider reports usable token counts, the app records those counts (including separately reported Claude cached input). Other attempts show as having no token data. The budget applies only to this LIMINAL OS profile; dollars and charges outside this profile are not tracked. Use your provider's own billing controls for a spending limit.

**Crew Permissions:** Open the Crew Quarters roster and select **Crew Permissions**. Disable Ollama, Claude, GPT, or Archive attachments independently for June, Kit, and Moss. Changes apply to new requests in every world and to staged worker requests at the moment they are claimed. Turning off the selected provider or Archive access deletes that built-in crew member's matching staged model approval in the same save. Turning the switch back on doesn't restore it; stage a fresh approval. Unrelated crew, providers and offline Arcade tickets are unaffected. They do not cancel already-sent requests. Enabled switches only make a provider eligible: exact per-request approval and request limits still apply. Changes are recorded locally without saving prompts, note text, or credentials in the permission audit.

**Crew Memory:** In the Archive or Crew Quarters, open **Crew Memory**. Save a reviewed note reference as a Decision, Preference, or Reference for a selected crew member. References follow the member across worlds and remain local; the feature never attaches them to a model request. If a note changes, the reference is marked changed until it is reviewed again. Removing the reference leaves the source note intact. You can explicitly queue a model review from a current reference. This only creates a draft task; sending still needs provider permission and exact-request approval. Changing or removing the reference invalidates a queued task or worker handoff.

**AFTERHOURS:** Travel via ETERNAL TRANSIT to the Midnight Corporation and open **Operations Floor**. Organize built-in and custom crew into Operations, Engineering, Research, or Creative, save a local department brief, and link real Workbench tasks. Status is read live from the same task board; moving a member moves their links without changing or starting any task. Custom crew start unassigned. Their assignments follow the same identity after rename and do not grant permissions. A custom recipient needs an explicit Arcade permission and a fresh queue confirmation for an offline follow-up. The department report shows reported token counts only, not charges. No external business actions, simulated productivity metrics, or finance integrations are enabled.

**DEAD SIGNAL:** Travel via ETERNAL TRANSIT to the local review terminal. Choose one existing Archive note, preview its scope, then approve that exact revision. The terminal stores only counts of headings, TODOs, FIXMEs, long lines and assignment-like lines, plus UTC time. It neither finds confirmed vulnerabilities nor reads other files, sends network traffic, or edits source material.

**ABYSSAL report files:** From **Evidence Archive → Preview citation report**, choose **Save this report locally as JSON**. The app saves the reviewed report as `citation-report.json` in a new folder next to the local Godot profile and shows its path. It neither overwrites earlier exports nor uploads anything. The file contains the claims you entered and source titles and references, so keep it private when appropriate. A changed report requires a fresh preview.

## Build

Install the standard Godot 4.8 stable editor and matching official export templates. Import editions/godot/project.godot and press F5 to run the main scene. From the repo root:

    godot --headless --path editions/godot --editor --import
    godot --headless --path editions/godot -- --smoke

On macOS, invoke the editor CLI at Godot.app/Contents/MacOS/Godot. Create the output directory first, then choose Project → Export or use absolute paths:

    godot --headless --path editions/godot --export-release "macOS" /ABSOLUTE/OUTPUT/LIMINAL-OS-Godot-macos.zip
    godot --headless --path editions/godot --export-release "Windows x64" /ABSOLUTE/OUTPUT/LiminalOS.exe
    godot --headless --path editions/godot --export-release "Linux x64" /ABSOLUTE/OUTPUT/LiminalOS.x86_64
    godot --headless --path editions/godot --export-release "Linux ARM64" /ABSOLUTE/OUTPUT/LiminalOS.arm64

CI pins SHA-512 hashes for editor and templates, runs the source scene smoke, then exports Windows x64, Linux x64/ARM64 and macOS Universal 2. Before extracting anything, each packaged smoke job compares the downloaded checksum manifest to the digest sent separately by the export job and verifies all four archives. It then launches the exported binary on its target OS; both Mac jobs also verify that the executable contains both Intel and Apple Silicon slices, that the extracted app holds what the archive holds, and that its ad hoc seal verifies. CI writes the editor's macOS archive again with fixed member times, so the published macOS archive is not the file the command above writes. Headless smoke does not establish native interactive graphics or performance. Linux ARM64 CI is not a physical Raspberry Pi test. CI attaches short-lived preview ZIPs and SHA-256 hashes, not releases. Download only `liminal-os-godot-preview`, from a run on `main` whose packaged smoke job for your platform passed. A run for a pull request or another branch builds code that has not been reviewed yet; its artifact is named `liminal-os-godot-unreviewed` and is not for use. The run's summary page shows the SHA-256 of the checksum list: `python3 editions/godot/tests/verify_godot_release.py FOLDER --manifest-sha256 DIGEST` checks the list against it and the four archives against the list. Without the digest the tool says that the list was not checked. Unpack into a new, empty folder: the system may load libraries that lie beside a program, and no setting in the app can stop that. This transport check is not an artifact signature, extraction sandbox, independent reproducible build, or protection from a compromised exporter.

macOS preview signing is ad hoc, not Developer ID signing or notarization. Gatekeeper may block downloaded previews; running the source in a trusted Godot editor is the preferred preview path. Do not disable Gatekeeper. Windows previews are unsigned. See [Godot's macOS export guide](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_macos.html).

## Copy one Electron colony memory

Export from Electron's Memory Archive, or use the Electron harness command `memory export --out FILE` in a world you own. In Godot, open **Archive → Copy one Electron colony memory**, select the local `.json` export, and confirm the read. Pick one colony entry and check its current title and text before saving it as a separate local Archive note. Choose Back to cancel. Existing same-title notes are never replaced.

This preview accepts version 1 memory exports up to 8 KiB with at most 64 entries, and titles up to 60 characters. It does not open Electron's database, migrate personal/project/department memories or revision history, or turn copied text into Crew Memory or a model attachment. The app does not upload the file. Keep memory exports private.

## Electron baseline and Godot parity gates

This is a migration checklist, not a list of features already ported.

| Area | Required acceptance |
| --- | --- |
| World and display | Twelve districts, layered overview, rail, walkable local floor, expansion gates, saved bays and layout; live clock, fixed/automatic light, motion/effects, scale and sound; keyboard and mouse. Godot now covers explicit motion reduction on the local floor and ETERNAL TRANSIT. System-motion following, broader effects/scale, and cross-edition profile compatibility remain open. |
| Fiction and simulation | Needs, jobs, factions, optional Platform 13 case/outcomes, crew routines, research adoption and rollback; none can start or alter a real task. |
| Sample and team workflows | Approval-gated checks, stale and ambiguous choice, receipt and patch export, bounded scheduling, dependencies, recovery, Staff, Academy, and a scratch Git handoff that leaves originals unchanged. |
| Agent workbench | Projects, jobs, event log, dependencies, task board, providers, approvals, memory history, workflow builder, engineering checks and genuine avatar activity. Scripted mode remains labeled non-AI. |
| Integrations | Scoped plugins, MCP, session import, worker enrollment/revocation, world and receipt exports, Studio and Multiverse capabilities where actually implemented. Roadmap items are not integrations. |
| Persistence and deployment | Isolated profiles, restart and error recovery, import/export, backup validation, migration on disposable copies, accessibility and physical platform checks. Never open a live Electron database directly from the preview. |

Keep project access and dispatch behind narrow typed operations; do not expose generic process execution, shell, network or arbitrary file access. Bind approvals to the exact action, test cancellation and default-deny scopes, keep model credentials out of saves/exports, and leave optional endpoints off until enabled. Use isolated fixtures for smoke tests without depending on user workspaces or provider accounts. Validate the interactive app on physical Apple Silicon and Intel before claiming device support; headless CI cannot prove interactive quality or Gatekeeper behavior.

### Save a recovery copy before changing versions

In the Godot app, choose **Comfort and display → Make a local recovery copy → Save recovery copy**. Only the instance that owns a readable profile can write the snapshot. The copy is a private JSON file in a unique folder alongside the live profile; it can contain notes and chat text, so do not upload or share it casually. It deliberately excludes pending worker approvals and pauses the task queue. It does not copy provider environment variables or the writer lock.

Use **Comfort and display → Check a recovery copy** to inspect one selected local JSON before attempting a restore. After you confirm the read, it checks the current profile format, paused Workbench and absence of pending worker approval, then shows counts only. It does not restore, edit, upload or validate every optional data section, nor does it certify compatibility with older builds.

To recover in the same or a compatible newer preview, close every Godot LIMINAL OS instance and worker. Keep an untouched copy of the current profile and of the recovery file. With the app closed, copy the recovery file to the live profile location, naming that copy `colony-v1.json`. Reopen, check the expected notes and tasks, and resume dispatch only when ready. Never overwrite the only copy of a working profile or remove an active writer lock. For an older build, use a backup from before upgrading; a snapshot containing newer task types or custom crew assignments is not a format downgrade.

A worker waiting for its start time returns `stopped` after clearing the saved handoff. An already-running worker returns `stopped` with a task ID only once the local cancellation is saved; a failed save returns an error. `stop_requested` from the separate Stop command is an acknowledgment of the signal, not a cancellation receipt.
