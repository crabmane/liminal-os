# LIMINAL OS Godot port

**Adaptive Local AI:** the Electron-only [first advisory source slice](ADAPTIVE_LOCAL_AI.md) introduces no shared settings contract or Godot execution path yet. Godot parity, physical ARM64 evidence, persisted assignments and live-model validation remain open.

Godot is a separate application in editions/godot. Electron and its existing profiles remain intact. A passing Godot preview does not establish feature parity or migration compatibility.

## What runs now

**HR Department** is available from Residential, Crew Quarters and the AFTERHOURS Operations Floor. Hire under June, Kit or Moss. Each sub-agent has a separate local identity. Enable the desired local actions in Crew Permissions before assigning work. The lead records who the hire reports to and gives nobody a permission. **Teams and leads**, the last button on that page, lists each team with its saved tasks and moves a sub-agent to another lead once you confirm it. A sub-agent on staff can lead too: their team goes with them when they move, and reports to their own lead if they are fired. A queued Arcade sample or local model task of somebody with a team can be handed down from its own page to somebody who reports to them and is already allowed that kind of task; you choose and confirm each one, and it still needs your approval to run. **Team report**, on the Teams and leads page, counts what each team has on the task board and the token counts its model replies came with, and saves exactly the text you reviewed as a local file when you ask. The task board holds sixty-four tasks; **Clear finished tasks**, on the board, takes the finished ones you choose off it after saving a copy of them as a local file. The department ledger holds forty-eight handoffs; **Clear acknowledged handoffs**, on the AFTERHOURS Operations Floor, does the same for those. The app cannot put either back. The Godot workbench uses explicit assignments and approvals.

HR protects existing travelers and the three original crew members. Complete or cancel a running reply first. Confirming dismissal closes this hire's queued work, removes any matching worker approval and resets permissions together, with a line in the permissions change log for each switch that was on. Off staff they stay in the World Directory with their place and journeys, finish a ride they are on, and board no other train. Existing notes, completed work and journey history stay available. Former staff count toward the 16 custom crew files. Rehiring the same file keeps local permissions off. See [the HR guide](../HR_START_HERE.md).

**Colony simulation:** Select **Colony simulation** in the Botanical District. Since 21 December 2026 the **Greenhouse** on the mall floor opens the SOMNIA outpost planner instead, by the owner's choice. It is a game layered on June, Kit and Moss: needs, duties, jobs, stock and events. Opening it saves nothing. Start its clock, run the ticks owed since the last save (one every 30 seconds, at most 120 after an absence) and save a job with their own buttons. It never starts or changes real work. A real task that one of them finishes is told among the events and lifts that mood, and one that fails lowers it, once and when the colony next changes. Any traveler on staff may be let into the colony, given a job there and let go again; one who leaves the staff leaves the colony too. Each reply that one of the colony gives you in **Crew chat**, once it is saved, is company for them here, as in Electron: 15 social and 2 mood, when the colony next changes. The colony keeps the time of the last reply and no word of it. Unlike in Electron, the model is not told of moods or factions, so nothing of the game is sent with a message. A build from before this cannot read a colony with guests, and leaves it alone.

**Factions:** Once the colony's clock has started, **Open the factions** on its page lets you form the first three. June, Kit and Moss start in one each, and can change. Company lifts or lowers a mood, factions on bad terms may quarrel, and those on good terms may share a meal. A feast costs 10 rations and brings two factions closer; up to three more can be founded. A colony without factions runs as it always did. This is a game: it gives nobody a permission and touches no task. An older build keeps the factions but runs the colony without them.

**Exported session files:** In **Command Mode**, open **Usage and request limits** and select **Count an exported session file**. Choose who wrote it, Claude Code or Codex, then one `.jsonl` file of up to 1 MiB, and confirm that it may be read. You see how many records of each kind it holds, how many ended well, and the first and last UTC time. No prompt, answer, name, path or id from it is shown or kept, and neither program is started. Attaching the counts to a staff session is still in the Electron edition only.

**Research Lab:** Select **Open the Research Lab** on the colony page. It holds four experiments on made-up samples: an archive search, a retry after an interruption, two transit layouts and a review by one or two checklists. Run one, show its evidence, then keep the result or discard it; a kept result can be rolled back. Only which result was made or kept is saved, and the evidence is worked out again from the version it was made with. Your Archive, tasks, crew and the mall are neither read nor changed, and no model is started. While the transit layout is kept, the Botanical District and Hypernet Transit Hub offer **Take the garden shortcut** to each other, as in Electron. The other three kept results change no other tool.

**Platform 13 service concourse (proposed, not canon):** Select **12 Hypernet Transit Hub**, then **Service concourse · Platform 13 approach (optional)**. It is a walkable approach behind the hub: an access corridor, a service bend and a platform overlook above a railway void that cannot be entered. The directory lists districts 01 to 12 and the maintenance sign reads `SERVICE ACCESS — PLATFORM 13 →`; both are plain text and need no sound, colour or motion. Walk with the arrow keys or the pointer, read a sign with Enter or the pointer, and leave with Escape, the doorway or **Back to Hypernet Hub**. It starts no case, gives no ticket, needs no train, unlocks nothing and saves nothing. The story does not start here; it is in the casebook described next. Brief and evidence: `docs/multiverse/briefs/001-platform-13-service-concourse.md`.

**Sample guide checks:** In the Engineering District choose **Open Arcade QA fixture**, then **Open the sample guide checks**. Three made-up storefronts each have a README with one link that leads nowhere. Checking one names the line, says which guides could stand in, and shows a patch when exactly one fits; with two, no patch is made until you choose. The patch is shown, copied, or saved as a new file, `closing-shift.patch`, in a folder of its own beside the profile; `git apply` takes it in a copy of that README, which is yours to do. The check reads none of your files and changes none. **Run the Academy's three examples** holds the same check to answers written down beforehand and saves nothing. At most 12 checks are kept until you clear them, which takes two presses. No check runs while dispatch is paused.

**Night Shift:** On that same page choose **Night Shift for these checks** to have one of the three sample checks run at an hour you approve: in 15 seconds, to try it, or at one of the next 24 full hours, once or on up to seven nights in a row. It runs only while the app is open. A night that is more than 15 minutes late is marked as missed and is not made up later, and one that falls due while dispatch is paused waits within those 15 minutes. If a sample is no longer the one you approved, or 12 checks are already kept, that night does not run and says so. Each waiting night can be cancelled by itself, and the rest of a series together. It uses no model, network or file of yours, and nothing here wakes or starts the app.

**Workflows:** On that same page choose **Workflows for these checks** to put a recipe together from a link check, its verification, an inspection, your own review, a draft and a collection. Lists and ticks say which step waits for which, and saving checks the whole: 5 to 12 steps, no circle, and every draft behind your review. A saved recipe never changes; a change is saved as its next revision, and at most 20 are kept. Approving a run checks one of the three samples and stops at the review with the patch in view. **Approve the evidence** writes the draft on the page, where you can save it as a Markdown file in a folder of its own; **Decline** skips it, and a sample that changed in between ends the run. No step runs a command, uses a model or the network, sends anything or changes a file of yours. Clearing takes two presses, and clearing the checks takes the runs that name them.

**The missing Platform 13 (optional story):** Open **Colony simulation**, then **Open the casebook**. Take the ticket, follow three leads in any order, replay closing time and choose one of two endings, which you can change later. Each step names the district it is set in and can be taken on that page, so nobody has to travel. **Put the case away** hides it and loses nothing; starting over takes two presses. It is fiction: it reads none of your files, changes no clock and unlocks nothing, and no task waits for it. The words are the Electron edition's. The scene is shown whole instead of line by line, June always lends the voice, and the ending marks no map.

**Crew life (a simulation):** Open **Colony simulation**, then **Open crew life**, to read what each crew member does off duty at this hour, or that they are at work on a saved task. Pick any two and **Offer them a shared scene**: watch or skip it, place its decoration at home or keep it in storage, and hold or skip a debrief on a bench in the Botanical District. Every choice can be changed later except that a scene once watched and a debrief once held stay so until you forget the friendship. At most 60 friendships are kept. It is fixed fiction with nothing in it but names; it starts, delays, changes and approves no work and gives nobody a permission.

**Generated wings:** Select **Generated wings** in the Backrooms Sandbox. Since 21 December 2026 the **Passage Gate** on the mall floor opens the Community Catalog instead, by the owner's choice. The screen shows one wing of the open station at a time: a 7 by 7 deck with a gate on each side, its district and its nook. The decks match the Electron edition's for the same place. **Walk north**, **east**, **south** and **west** move one wing; the keyboard stays on the button, so Enter keeps walking. **Return to the Atrium** goes back to the passage hub. Walking saves nothing. Choose Empty, Settee, Fern, CRT terminal or Reading lamp and select **Save wing nook** to furnish a wing; at most 256 nooks are kept.

Every wing also has room for one building. Choose it from the list and select **Build here**; its line says what it is a way in to, and **Open** goes there. A Command Office and an Approval Desk open Command Mode and count its tasks, an HR Department opens the staff page, a Workflow Hall opens the workflows for the sample checks, a Colony Commons opens the colony simulation, and a Server Room shows numbers measured when it opens: memory in use, processor threads, this app's own memory where the build reports it, crew tasks and the day's tokens. **Demolish the building** puts the wing back as the seed made it. Building costs nothing, does no work and gives no permission; at most 64 buildings are kept. The Project Lab, Automation Plant, Engineering Lab, Plugin Store and Relay Tower are left out, because this edition lacks the pages they open. The walkable map and other seeds are not ported from Electron.

At the foot of a wing's page, **Furnish the block** puts the furnishing chosen in the nook's list in every nook of the 3 by 3 or 5 by 5 wings around you, and Empty empties them. **Clear every nook in this seed** empties all of them. **Undo last bulk change** puts back what the newest of these replaced, also after a restart, and leaves alone any nook you edited since. A bulk change happens whole or not at all.

South-west of the passage hub is the **Crew Neighborhood**, twelve homes on four pages of the wings: walk south, then west. Each page has a picture of its streets, says who lives in which home, in the order the crew joined, and names its other places. It is a simulation and saves nothing.

**Keyboard travel and shared tools:** Press **F6** from the mall floor or another panel to focus the World Directory's traveler picker. **Tab** reaches the available train route, then shared Command Mode, Crew Quarters and Archive. Use **Enter** to select the focused button. The shared tools don't require a train ride, and opening them doesn't activate a task. Press F6 to return to the directory.

**Reduce motion:** Open **Comfort and display**, or choose **Atrium** on the local floor, then toggle **Reduce motion**. The Godot preference is stored locally. Where Windows or macOS is set to reduce motion, it starts on, and the button says **On, from this computer**; anywhere else it starts Off, for old profiles too. Select it to have motion in spite of the computer, and again to follow the computer. A change made in the computer's settings is taken up when you come back to the app. On skips intermediate steps along an otherwise valid mall path and keeps the scenery still aboard ETERNAL TRANSIT. Controls, journey timing, arrivals, and task dispatch are unchanged. It is not an import of Electron's preference. Linux desktops do not tell the app, so there the button is the only way.

**Reading size:** In the same **Comfort and display** panel, pick **100%, 125%, or 150%**. This enlarges headings, explanations, read-only content and status text in Godot. It persists in the Godot profile and recovery copy. Button captions, editable fields, the top-bar clock and map art stay at their standard sizes. This is not Electron's whole-window zoom or an accessibility certification.

See the [Multiverse roadmap](multiverse/ROADMAP.md) and [status](multiverse/DEVELOPMENT_STATUS.md) for the cross-world expansion and its verified scope.

The native Godot scene has twelve selectable districts using the original layout and service data, switchable map layers, transit arrivals, an isometric local floor with room hotspots and collision-aware movement, and four expansion gates with simplified block previews and saved bay names. The Archive stores notes in its own local profile. Arcade QA previews and runs a real link check on a bundled fixture and saves a receipt; the fixture is not a live AI run. The clock follows your device and the map supports automatic or fixed lighting.

Command Mode and the Industrial workflows panel now include a native offline task board. Queue a built-in operation, assign one of the three labelled crew roles, and optionally require an earlier task to finish first. The board shows queued, completed and cancelled tasks and records real actions in a local event log. The approval binds the operation to the exact note contents or bundled fixture, rejects changed inputs and cannot be reused after completion. The current recipes are counting words in one selected Archive note and the bundled Arcade QA check. They use no model and are not autonomous.

June, Kit, and Moss can chat or take a reviewed model task. The provider defaults to Ollama; Claude (Anthropic API) and GPT (OpenAI API) are optional. In **Crew Chat**, select a provider and an exact model ID. For Claude, supply `ANTHROPIC_API_KEY`; for GPT, supply `OPENAI_API_KEY` in the environment used to launch the app or Godot editor. The app does not store keys or request ChatGPT/Claude login credentials. API billing is separate from chat subscriptions. For Ollama, install a local model yourself and [disable daemon cloud features](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). See the [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create) and [OpenAI Chat Completions API](https://developers.openai.com/api/reference/resources/chat) for the provider interfaces.

**Optional LM Studio desktop chat:** Start your own trusted [LM Studio loopback server](https://lmstudio.ai/docs/developer/openai-compat), with a local model, on the default port 1234. Enable **LM Studio local chat** for June, Kit, or Moss in **Crew Permissions** (off by default), then choose it in Crew Chat and preview the exact request. If the server requires authentication, supply `LM_API_TOKEN` in the launcher environment, not in chat. Only the current text and role instructions go to `http://127.0.0.1:1234/v1/chat/completions`; no Archive notes, prior chat, custom crew, Workbench jobs, worker jobs, model downloads, or tools are supported by this adapter. Do not run the server on your network for this feature. The integration test uses a synthetic HTTP fixture, not live LM Studio inference.

**Optional Magnitude desktop chat:** Start a trusted [Magnitude](https://github.com/magnitudedev/magnitude) instance locally with network access disabled and a compatible model already downloaded. Enable **Magnitude local chat** in Crew Permissions (off by default), select Magnitude in Crew Chat and enter the exact model ID (for example, the ID shown by Magnitude, not a URL). Review and approve the exact request. Only the current prompt and role instructions go to `http://127.0.0.1:10100/inference/v1/chat/completions`; no Archive attachments, prior turns, custom crew, Workbench or headless worker tasks. Optional authentication reads `MAGNITUDE_API_KEY` from the launch environment. The normal local limit is 10 requests/day; no fallback, remote server, downloads or tools. See [Magnitude setup](MAGNITUDE.md). Protocol-fixture verification is not live model inference.

1. In **Archive**, you can copy one explicitly selected small UTF-8 project file into a new local note. Inspect the contents first; the original is never changed.
2. In **Command Mode**, queue **Ask a crew member to review an Archive note**, pick a note and crew member, and optionally require a predecessor.
3. Open the task, review the exact message, attached note, endpoint, and model, then approve one request. Cloud providers can receive that text and meter it. Nothing runs on dependency completion alone.
4. Read the saved result. Optionally copy it into a new Archive draft. No implicit original writes, no shell, no network tools or plugin loading, no retry after a restart or cancellation. Clearing a chat does not clear separately recorded tasks or provider-side records.

**Model defaults:** In Crew Chat, select a provider and model and choose **Save this agent’s model default**. Future chat previews prefill it (only supported providers in task previews), but you can override it and must still acknowledge the provider and approve each exact request. Work remains owned by the runtime if a world scene is replaced. The desktop core runs while its app process lives; the one-shot worker below is separate, and there is no background daemon.

**Run one approved task without the desktop:** On a model task preview, use **Save one approval for headless worker**. It saves the approved text locally for ten minutes and makes no request. Close the desktop. In a packaged app, open a terminal in the app's own folder and enter the line the task page shows, for example on Linux:

    "./LiminalOS.x86_64" --headless -- --worker-once

On Windows it is `.\LiminalOS.exe --headless -- --worker-once`, and the terminal there does not wait for the app. The page has a button that copies the line; paste it before you close the app, because on some systems the copy is gone once the app is closed. Keep the terminal open until the worker has ended. An answer can take two minutes, or the five or ten chosen as the reply time limit when the task was approved; open the app again to see it, and if it is read-only or still shows the task as running, close it and open it later. If that does not pass, the worker was cut off and left a writer lock: with every LIMINAL OS instance and worker closed, delete the folder `colony-v1.json.writer` beside the profile. From the repository:

    godot --headless --path editions/godot --script res://src/worker_once.gd -- --worker-once

Use the same OS account/profile and the chosen provider's normal environment variables. The preview can set the earliest start to now or after 1, 2, or 5 minutes. An early invocation sends nothing and leaves the approval intact; add `--wait-until-due` after `--worker-once` to let this explicitly started process wait for the selected window. It holds the profile's writer lock while waiting. Nothing launches the worker automatically. The command attempts exactly one approval, consumes it before any request, saves the receipt, and exits. It does not start a listener, retry unobserved actions, or keep processing other tasks. Reopen Command Mode to see the result. To undo a staged approval before running, choose **Revoke worker approval** on the task. The desktop pause control also revokes it.

To request a stop from a second terminal while a headless worker is waiting or active:

    godot --headless --path editions/godot --script res://src/worker_once.gd -- --worker-stop

A packaged app takes `--worker-stop` the same way, in place of `--worker-once`.

This targets only the worker associated with the current local profile lease, not the desktop or a future worker. It revokes a waiting approval or cancels LIMINAL OS's in-flight HTTP request. A remote model provider may still finish or bill a request it already received. The stop path has no network listener and does not grant the second process permission to write the profile.

The app only sends requests to the fixed endpoints (Ollama and LM Studio loopback and the two vendor HTTPS APIs), does not follow redirects, and does not send prior chat or read any additional files for the model. Approval is bound to the reviewed endpoint and exact request body. The provider may retain data or continue billing after client-side cancellation; do not attach keys or sensitive work unless you intend to share it. Native fixture tests check provider schemas and response rejection, selected text import, and an actual loopback HTTP task lifecycle using a fake daemon. They do not establish authenticated Claude/GPT inference or real Ollama inference. If no connection can be made, for example because Ollama is not running, the app says that nothing answered at that provider and that nothing was sent, and a chat message stays in its box until it is asked again or the app closes. The approval still counts as an attempt.

**Usage limits:** In **Command Mode → Usage and request limits**, set a local per-provider daily limit (UTC). Defaults are 10 attempts each for Claude, GPT, and LM Studio and 50 for Ollama. An attempt is reserved and saved before a request is issued; no paid call is retried automatically. If a provider reports usable token counts, the app records those counts (including separately reported Claude cached input). Other attempts show as having no token data. The budget applies only to this LIMINAL OS profile; dollars and charges outside this profile are not tracked. Use your provider's own billing controls for a spending limit.

**Crew Permissions:** Open the Crew Quarters roster and select **Crew Permissions**. Disable Ollama, Claude, GPT, or Archive attachments independently for June, Kit, and Moss. Changes apply to new requests in every world and to staged worker requests at the moment they are claimed. Turning off the selected provider or Archive access deletes that built-in crew member's matching staged model approval in the same save. Turning the switch back on doesn't restore it; stage a fresh approval. Unrelated crew, providers and offline Arcade tickets are unaffected. They do not cancel already-sent requests. Enabled switches only make a provider eligible: exact per-request approval and request limits still apply. Changes are recorded locally without saving prompts, note text, or credentials in the permission audit.

**Crew Memory:** In the Archive or Crew Quarters, open **Crew Memory**. Save a reviewed note reference as a Decision, Preference, or Reference for a selected crew member. References follow the member across worlds and remain local; the feature never attaches them to a model request. If a note changes, the reference is marked changed until it is reviewed again. Removing the reference leaves the source note intact. You can explicitly queue a model review from a current reference. This only creates a draft task; sending still needs provider permission and exact-request approval. Changing or removing the reference invalidates a queued task or worker handoff.

**AFTERHOURS:** Travel via ETERNAL TRANSIT to the Midnight Corporation and open **Operations Floor**. Organize built-in and custom crew into Operations, Engineering, Research, or Creative, save a local department brief, and link real Workbench tasks. Status is read live from the same task board; moving a member moves their links without changing or starting any task. Custom crew start unassigned. Their assignments follow the same identity after rename and do not grant permissions. A custom recipient needs an explicit Arcade permission and a fresh queue confirmation for an offline follow-up. The department report shows reported token counts only, not charges. **Typed expenses** keeps costs you type in yourself, from a bill or a receipt: a date, an amount, a three-letter currency, what it was for, a department if you want one and a short note. The operations report then adds them up by month, purpose and department, one currency at a time, beside the token counts and without the notes. The app cannot see prices or bills, so it checks none of it, and it pays nothing. No external business actions, simulated productivity metrics, or finance integrations are enabled.

**Discord status (optional, off):** In **Comfort and display → Discord status…**, two switches let the Discord app on the same computer show that LIMINAL OS is open, and, if you also want that, the name of the built-in world you are in. The page shows the exact lines first. A community room is never named, and no note, task, crew member, project, model or typed text is sent. The app takes the status back when you turn it off or close the app. It makes no internet connection for this; Discord does. **This build cannot turn it on yet:** Discord shows a status only for an application registered with it. The project owner makes one named exactly **LIMINAL OS** in the [Discord developer portal](https://discord.com/developers/applications) and tries it by starting the app with `LIMINAL_DISCORD_APPLICATION_ID` set to its public Application ID; once seen working, the ID goes in `APPLICATION_ID` in `src/discord_status.gd`. No bot, token or client secret is needed, and none may be put in this repository. [Discord says](https://docs.discord.com/developers/topics/rpc) that until it approves an application only the owner and up to 50 invited testers may use this connection. A Discord from Flatpak or Snap may keep its socket where the app does not look.

**DEAD SIGNAL:** Travel via ETERNAL TRANSIT to the local review terminal. Choose one existing Archive note, preview its scope, then approve that exact revision. The terminal stores only counts of headings, TODOs, FIXMEs, long lines and assignment-like lines, plus UTC time. A pasted snapshot or one selected file is also checked, one line at a time, against four fixed text patterns: a secret-like name given a quoted value, a call that runs a command or evaluates text as code, an address that starts with `http://` and is not this computer, and a setting that turns off certificate checking. The report keeps a count and line numbers for each, never the matched text, and can be saved as a file beside the profile. A line number is a place for a person to read, not a finding. It neither finds confirmed vulnerabilities nor reads other files, sends network traffic, or edits source material.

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

Run one export of the project at a time: the editor puts every macOS app together in the same temporary folder. To see that a published archive holds what the commit makes, follow [Make the same files on your own computer](REPEAT_A_BUILD.md).

macOS preview signing is ad hoc, not Developer ID signing or notarization. Gatekeeper may block downloaded previews; running the source in a trusted Godot editor is the preferred preview path. Do not disable Gatekeeper. Windows previews are unsigned. See [Godot's macOS export guide](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_macos.html).

## Copy one Electron colony memory

Export from Electron's Memory Archive, or use the Electron harness command `memory export --out FILE` in a world you own. In Godot, open **Archive → Copy one Electron colony memory**, select the local `.json` export, and confirm the read. Pick one colony entry and check its current title and text before saving it as a separate local Archive note. Choose Back to cancel. Existing same-title notes are never replaced.

This preview accepts version 1 memory exports up to 8 KiB with at most 64 entries, and titles up to 60 characters. It does not open Electron's database, migrate personal/project/department memories or revision history, or turn copied text into Crew Memory or a model attachment. The app does not upload the file. Keep memory exports private.

## Electron baseline and Godot parity gates

This is a migration checklist, not a list of features already ported.

| Area | Required acceptance |
| --- | --- |
| World and display | Twelve districts, layered overview, rail, walkable local floor, expansion gates, saved bays and layout; live clock, fixed/automatic light, motion/effects, scale and sound; keyboard and mouse. Godot now covers explicit motion reduction on the local floor and ETERNAL TRANSIT, and follows the system's own setting on Windows and macOS. Following it on Linux, broader effects/scale, and cross-edition profile compatibility remain open. |
| Fiction and simulation | Needs, jobs, factions, optional Platform 13 case/outcomes, crew routines, research adoption and rollback (the Godot edition has needs, jobs, factions, the case, and the crew's scenes and off-duty hours, and the lab's experiments, keeping and rolling back, and the garden shortcut that a kept layout opens); none can start or alter a real task. |
| Sample and team workflows | Approval-gated checks, stale and ambiguous choice, receipt and patch export, bounded scheduling, dependencies, recovery, Staff, Academy, and a scratch Git handoff that leaves originals unchanged (the Godot edition has the three sample checks with the choice and the patch to copy or save as a file, the Academy's three examples, Night Shift and the workflow builder for the checks; the Git handoff is not ported: it starts Git, and this edition starts no other program). |
| Agent workbench | Projects, jobs, event log, dependencies, task board, providers, approvals, memory history, workflow builder, engineering checks and genuine avatar activity. Scripted mode remains labeled non-AI (the Godot edition's workflow builder runs the sample guide checks; the engineering checks are not ported, for the same reason as the Git handoff). |
| Integrations | Scoped plugins, MCP, session import, worker enrollment/revocation, world and receipt exports, Studio and Multiverse capabilities where actually implemented (the Godot edition counts what is in one exported session file). Roadmap items are not integrations. |
| Persistence and deployment | Isolated profiles, restart and error recovery, import/export, backup validation, migration on disposable copies, accessibility and physical platform checks. Never open a live Electron database directly from the preview. |

Keep project access and dispatch behind narrow typed operations; do not expose generic process execution, shell, network or arbitrary file access. Bind approvals to the exact action, test cancellation and default-deny scopes, keep model credentials out of saves/exports, and leave optional endpoints off until enabled. Use isolated fixtures for smoke tests without depending on user workspaces or provider accounts. Validate the interactive app on physical Apple Silicon and Intel before claiming device support; headless CI cannot prove interactive quality or Gatekeeper behavior.

### Save a recovery copy before changing versions

In the Godot app, choose **Comfort and display → Make a local recovery copy → Save recovery copy**. Only the instance that owns a readable profile can write the snapshot. The copy is a private JSON file in a unique folder alongside the live profile; it can contain notes and chat text, so do not upload or share it casually. It deliberately excludes pending worker approvals and pauses the task queue. It does not copy provider environment variables or the writer lock.

Use **Comfort and display → Check a recovery copy** to inspect one selected local JSON before attempting a restore. After you confirm the read, it checks the current profile format, paused Workbench and absence of pending worker approval, then shows counts only. It does not restore, edit, upload or validate every optional data section, nor does it certify compatibility with older builds.

To recover in the same or a compatible newer preview, close every Godot LIMINAL OS instance and worker. Keep an untouched copy of the current profile and of the recovery file. With the app closed, copy the recovery file to the live profile location, naming that copy `colony-v1.json`. Reopen, check the expected notes and tasks, and resume dispatch only when ready. Never overwrite the only copy of a working profile or remove an active writer lock. For an older build, use a backup from before upgrading; a snapshot containing newer task types or custom crew assignments is not a format downgrade.

A worker waiting for its start time returns `stopped` after clearing the saved handoff. An already-running worker returns `stopped` with a task ID only once the local cancellation is saved; a failed save returns an error. `stop_requested` from the separate Stop command is an acknowledgment of the signal, not a cancellation receipt.

### Distribution notices

New 2D candidate ZIPs produced by the packer command-line tools contain
the project's original MIT license and the upstream Godot 4.8 engine
license/copyright notices as root-level files. They use the same pinned
upstream texts as the 3D distribution ([provenance](../editions/godot-3d/notices/README.md)).
The Mac notices sit beside the sealed app, not within it. The packers
verify the repeat hash after adding them; the manifest verifier checks the
notice bytes and mode before the hosted native jobs extract the archives.
Previously created artifacts lacking the notices must be checked using
their own exact source checkout and must not be relabelled as the new
notice-bearing candidate. This does not prove publisher signature,
installed behavior, or independent licensing review.

Local 2026-12-24 evidence (notice-bearing candidate, pinned official
Godot 4.8-stable templates SHA-512 as in the workflow): four real platform
archives were produced, the pinned manifest and license contents passed,
and `export_twice_compare.py` compared 15 exported files and reproduced
all four archive checksums from two fresh exports of the committed
source. The actual extracted Linux x64 app returned `GODOT_SMOKE_OK`.

| 2D archive | Bytes | SHA-256 |
|---|---:|---|
| Linux ARM64 | 30139955 | `6142390755006a6eb8f41f753933c91bcd14af5378f0324a436aebe55a698206` |
| Linux x64 | 32085875 | `d6c3c1ee68736c99fe0834d3a3098f4e234fd6dbb4bb55728fece1e94be5c0ab` |
| macOS Universal | 60326819 | `621c8fc6314aef731b7e956843a1caafeb0d886202a1da4cb298ab61c0704420` |
| Windows x64 | 39178803 | `ff1011b9a977feda7aa571303b61b2914452b365c3a240ec2d302413664d6426` |

On this Linux workspace, 782 of 783 2D Python tests passed (one skip);
all seven 3D packaging/verification fixture tests passed. The four
archives are not published. Native Windows, Mac Intel/Apple Silicon and
Linux ARM64 launches, a separate machine rebuild, native accessibility,
physical devices and the final unified release commit remain open.

### Rebuilt together after the Update Center synchronization (2026-12-25 UTC)

All seven Godot 2D/3D candidate archives were rebuilt from the same committed
source tree `a956214c554cc70b67bb5305ed9680c6c784857f` (branch commit
`19476e41a8a86f9d42f8a71f83230d88e30c164a`). This incorporates main
`d37de415` and the main-owned Update Center confirmation. The official 4.8
export templates were downloaded again and SHA-512 verified against the pinned
value. The 2D export and two fresh committed-source exports compared 15 files;
all four repacked archives reproduced their hashes (`GODOT_EXPORT_TWICE_OK`).
The manifest pin and all license notices passed verification, and the extracted
Linux x64 archive returned `GODOT_SMOKE_OK` on a disposable profile.

| 2D archive | Bytes | SHA-256 |
|---|---:|---|
| Linux ARM64 | 30147069 | `9f93377d9512e3050b6f2517165cc81c1993ae2ccc42b9511537066f945a1ed0` |
| Linux x64 | 32093076 | `48a595f0fb228a92a55a6cc40426ed7571f852f426d5473667e3e98c145ea0fb` |
| macOS Universal | 60335081 | `625d560c0617f7a0881493d0fa2da723308043bf5275c79fddb71278fdf0449d` |
| Windows x64 | 39186531 | `c40f0704654ac8ebfd982d7f750cf763817217ba2432a8133b77e5e2f94fdf93` |

The three 3D archives again matched the notice-bearing digests in
[the 3D distribution report](../editions/godot-3d/DISTRIBUTION.md) on two clean
imports/exports per target; the exact Linux x64 ZIP passed the native verifier
and two headless launches. All 29 focused packaging/verification Python tests
passed. This is a single Linux workspace validation of the synchronized
candidate; native Windows/macOS/Linux ARM64, graphical/hands-on tests,
independent-machine checks, the five Electron archives from the same final
commit, and final release review remain separate gates. No archives were
published.

### Consolidated 3D crew / world SDK candidate, 2026-12-25 UTC

Actual local build inputs: committed candidate
`e881298b6e85ae0b7a9c41b66119746544d27acf` (tree
`09ef592e70dfe3991dfde9c97df0288ff74260d7`), Godot 4.8-stable editor,
official SHA-512-pinned export templates. Seven candidate archives from this
same runtime tree include the checked-in 3D crew UIDs and SDK removal guard.
All four flat exports validated their checksum list and exact notices;
15 export files compared across two fresh source copies and the four
archive digests repeated (`GODOT_EXPORT_TWICE_OK`). The extracted Linux
x64 2D app returned `GODOT_SMOKE_OK`. Each 3D archive was built twice,
CRC, launcher architecture and exact notices verified; Linux x64 3D
validated the archive and started the extracted binary twice, with no
notebook written. No native Windows/macOS/ARM launches, graphical
installation, signature/trust or independent machine repeat is claimed here.

| Archive | Bytes | SHA-256 (repeat matched) |
| --- | ---: | --- |
| LIMINAL-OS-Godot-linux-arm64.zip | 30156586 | `4bb335d1b748652484ac746aea42aef61b50357c84636dd77168849a4163681f` |
| LIMINAL-OS-Godot-linux-x64.zip | 32102452 | `88f482a0c9225651ae22fe0463e58aaf2a6e6bc5fbd454df46448f8a8732102f` |
| LIMINAL-OS-Godot-macos.zip | 60346515 | `b6423e4a0b9d85faf9a1c5cd14c4efff797444dd20d74057e71b8c5b6aecc2e0` |
| LIMINAL-OS-Godot-windows-x64.zip | 39196188 | `4b9ecb42875e569ba40b89210e94e079eee26a75a99d7f5b4ec1bca5389e0e70` |
| LIMINAL-OS-Godot-3D-0.48.1-linux-x64.zip | 30456100 | `6e8eac43e00e8571c1fd146d51d0db9817ae70c04e865188d024088e819f8800` |
| LIMINAL-OS-Godot-3D-0.48.1-macos-universal.zip | 58699071 | `01fa3bd17221220b2efde86615aed57ccddf6122b98f9adae482ca5e817b21e7` |
| LIMINAL-OS-Godot-3D-0.48.1-windows-x64.zip | 37604468 | `5c068960080a9b1e959214666e597eaf67050f5a6a0c20c3dc0e5d5f10e04088` |

These are unpublished local candidates, not the complete 12-archive release
set or evidence for another commit. Later Electron-only work does not change
the Godot scene bytes, but the final release still needs exact-head provenance.

### Native Linux engineering preview and editor-only resource boundary (26 December 2026)

A clean exact staged Godot 2D source (`def7b9c0db54d1a4c4a0e727adb183076c9b6b55`)
had an editor-only export hook included in its runtime resource archive even
though the hook was not a runtime entry point. The narrow reviewed correction
adds `addons/sealed_export/*` to all four presets, keeping the hook enabled
at editor build time and preserving its empty native extension-list seal.
The existing repeat-export verification now explicitly refuses duplicate
resource names, the editor-only addon, or a missing/changed extension-list seal.

Independent actual old resource ZIP fails the new gate; four corrected
platform-selected resource ZIPs pass with the same raw radio digest. Only
the four addon scripts/remaps disappear (UID cache changes accordingly).
Two corrected actual Linux x64 native builds reproduced byte-for-byte:
79,550,016-byte ELF, SHA-256
`8ff49ac6babd6324a84f3ea82d15201583d9699876b200598b3fee6a5fb00456`;
32,808,876-byte notice-bearing ZIP, SHA-256
`b7f0f4d08aa3cc34d28e1518ad2655eee0195bb51a1fe10e142393d12252aec3`.
Actual extracted native headless startup, profile recovery, lease handling
and all five adjacent override refusal checks passed. The official editor
also mounted the native executable's embedded resources, proved exact raw
recording/pin, missing addon and empty seal, and ran the actual Station radio
control and profile-isolation source fixture. That embedded-resource check
does not simulate or claim physical audio, graphical interaction or native
runtime test-script execution. Windows/macOS/ARM64 graphical/native, signing,
notarization and public stable release are not verified by this evidence.
