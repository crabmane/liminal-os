# LIMINAL OS — build status

Source spec: `LIMINAL_OS_Version_14.0_Infinite_Mall_Colony_Master_Prompt.txt` (Downloads), 3,688 lines.
Order agreed with the user: walkable world (milestone 1, done) → P0 core (milestone 2, done) → AI model (milestone 3, done) → next items below.

## Unreleased — Claude replies stream word by word

- On your Claude plan, each step now runs Claude Code with `--output-format stream-json --verbose --include-partial-messages`. Once a step is known to be the final answer, its text appears in the Claude tab as it arrives, with a blinking cursor (still under reduced motion, no blink). Tool decisions never stream; steps still show as before.
- The streamed text is broadcast as `task.delta` with `Kernel.signal`, which reaches listeners without being stored in the events table. The chat keeps it in memory only; when the turn ends, the usual single reply is stored.
- The API-key path still answers at the end of the turn. The connection test in Settings still uses plain `json` output.
- Not yet verified against a real Claude Code run: the parser expects `stream_event` lines whose `content_block_delta` carries a `text_delta`, and the final `result` line.
- Tests: reading a partial answer (escapes cut in half), a fake `claude` writing stream-json in split chunks, the stream flags, the chat streaming word by word without storing it twice, and a tool decision never streaming. 102 tests.

## v0.22.0 — more modelled props (Blender)

- `scripts/blender/props.py` now also models the streetlight, the shrubs, the store's shelf bays, the checkout counter, the back-room cabinet and the warehouse pallets. They ship in the same `models/props.glb` (11 props, about 1,000 faces in all).
- world.js keeps every box-built version as a stand-in and swaps in the modelled prop once the file loads, at the same place and size; colliders are unchanged. If the file fails to load, the boxes stay.
- Shelves are four 3 m bays per run, with price-rail lips and a header; the products still sit on the same levels. Shrubs keep their sizes, each turned differently. Pallets keep their footprint, so the backup cartons still stand on them.
- The streetlight lens and the till screen stay glowing boxes in code, since the props are drawn with plain matte materials.
- Fixed: the monitor inside a project building stood under the desk; it now stands on it.
- Not modelled yet: walls, floors and terrain (still built in code on purpose), the back-room table with its plaid cloth, storefront blocks and awnings, interior tables and benches, construction-site pieces.
- Tests: `test/props.test.js` checks the GLB holds all 11 props at the origin, each standing on the floor. 97 tests.

## v0.21.0 — agent swarms

- A new **Swarms** tab: pick a project, describe the work, tick at least two roles and start. Each role is its own Claude agent with its own brief:
  - Researcher: finds what in the project bears on the request; reads only
  - Implementer: makes the change, as the autonomy level allows
  - Reviewer: looks for problems and names file and line; reads only
  - Tester: finds or writes the tests and runs them if allowed
- Each member runs as an ordinary agent task, so approvals, the audit log and the task budget apply to each one. Members run side by side, as many at once as Settings → concurrent tasks allows (2 by default); the rest wait their turn.
- When every member has ended (done, failed, or waiting for approval), a coordinator task, run by the Claude agent, combines their answers into one reply: what was found, what changed, what still needs you, and where the members disagree. If no member finishes, the swarm ends as failed without a coordinator.
- The tab shows each member's status, what it is doing right now (its last tool and path, never file contents), its answer when unfolded, approvals it left waiting, and the combined answer. Cancel swarm stops its agents and cancels the changes they left waiting.
- In the world, each role gets its own figure and shirt once a swarm has run: they wait in the back room, sit at the office desks, and line up at the project's door in two rows while they work.
- A swarm of three uses about four replies' worth of your plan; the tab says so.
- Schema version 5 adds the `swarms` table.
- Tests: `test/swarm.test.js` covers a three-role swarm (separate role agents, never more at once than the limit, the coordinator after all members, its goal carrying each answer and the waiting approval, an approval decided later), bad input, a swarm whose members all fail, cancelling, and a swarm cut off by a restart ending instead of hanging. All with a fake Claude. 97 tests.

## v0.20.0 — talk to Claude from the console

- A new **Claude** tab in the console: pick a project, type a message, press Send (or Ctrl+Enter). Claude reads, searches and, as the autonomy level allows, changes files and runs the project's tests. Conversations are kept per project and listed on the left; New chat starts another, and a finished chat can be deleted.
- Each message runs as an ordinary agent task, so the broker applies unchanged: autonomy levels, approvals, the audit log and the task budget. It runs on your Claude plan through Claude Code by default, or on an API key if Settings says so; the tab says which.
- Steps appear as Claude works: "Thinking…", what it reads or searches, how many characters or matches came back, what it writes and whether that is waiting for approval. Steps show paths, search terms and counts, never file contents.
- One reply per message. If a change waits for approval, the reply says which approvals to look at in the Approvals tab, and when you decide them the chat notes the outcome. A failed, cancelled or interrupted turn says so in the chat. While a reply is running, Send is off and Cancel reply stops it.
- Claude sees the conversation so far with each new message, newest turns first, up to about 12,000 characters; older turns are left out and it is told so.
- The reply text arrives when the turn ends, not word by word: Claude Code answers one decision per step. (Streaming came later; see Unreleased.)
- Schema version 4 adds the `chats` and `chat_messages` tables.
- Tests: `test/chat.test.js` covers a turn with a tool call and its live steps (a secret in the file never reaches the chat or the progress events), the second turn carrying the conversation, a turn refused while one runs, the history limit, bad input, another project's chat, a failure, deleting a chat, and an approval noted once decided. All with a fake Claude. 94 tests.

## v0.19.0 — US weather: °F, mph and official NWS alerts

- A place in the United States now shows °F, mph and inches by default; elsewhere °C, km/h and mm. Settings → Weather → Units can force either. The place search records each result's country.
- For US places the kernel also asks the National Weather Service (api.weather.gov, free, no key) for the alerts in force at the place's coordinates, on every weather update (at most every 30 minutes). Places outside the US never contact the NWS.
- Official alerts appear in the calendar as Weather alerts marked NWS, on every day they cover, with their end time and the NWS headline on hover. On those days they replace the forecast-derived alerts.
- The Calendar shows an "Official alerts in force" box, and the world's HUD names the most severe warning in force, for example `PROJECT ROW · JUNEAU 37°F LIGHT DRIZZLE · ⚠ WINTER STORM WARNING`.
- If the NWS cannot be reached, the forecast still updates, the last official alerts are kept, and the Calendar says the alerts could not be checked.
- Places saved before this version have no country, so they show metric units until they are picked again in Settings.
- Tests: US units in the forecast and derived alerts, NWS alerts spanning days and replacing derived ones, which alerts are in force, no NWS request outside the US, an NWS failure keeping the forecast, and the HUD label. 90 tests.

## v0.18.0 — the world shows the live weather

- With a place set in Settings, the forecourt and Project Row show the current conditions there (`src/renderer/weatherfx.js` turns the weather code into a look):
  - drizzle, rain and heavy rain: falling streaks, denser as it gets heavier, slanting with the wind
  - snow: drifting flakes, pushed by the wind
  - fog: the view closes in to about 22 m
  - clear sky: a little more distance and no rain sound
  - thunderstorm: heavy rain, a sky flash every 6 to 20 seconds and thunder a moment later
- Rain and snow fall only outdoors: a drop that would land under a roof is not drawn. Indoors you hear the weather, muffled, but see nothing.
- The rain sound follows the actual rain, from silent on a dry night to about twice the usual level in a storm.
- The HUD shows the live conditions next to the zone name, for example `PROJECT ROW · LEEDS 9°C RAIN`.
- With weather off, or before the first update, the world keeps its usual damp night, with the same fog and soft rain sound as before.
- The kernel now also fetches the current wind speed. It updates every 30 minutes; the world changes when an update arrives.
- Tests: `test/weatherfx.test.mjs` covers the code-to-look mapping, the HUD label, wind, the fallback to the usual night, and the rain sound scaling without touching the other sound layers. 86 tests.

## v0.17.0 — day and week views, live weather (spec §83)

- The Calendar has Day, Week, Month and Agenda views. Day and Week show an all-day row (weather and alerts), then the hours that have something, with 09:00 to 17:00 always shown. ‹ › move by a day, a week or a month. Double-click a day in Month to open it in Day.
- **Weather**, off until you pick a place in Settings (search by name, then choose from the results). Uses Open-Meteo, which is free and needs no account. Searching sends the name you type; after that only the place's coordinates, rounded to 0.01°, are sent. Nothing is sent while no place is set.
- The kernel fetches a 16-day forecast plus current conditions, at most every 30 minutes, from the main process's one-minute timer. Each day shows its conditions and low–high temperature as an all-day **Weather** item. The Calendar header shows the place, the current temperature, when it was updated, and an Update now button. A failed update keeps the last forecast and shows the error.
- **Weather alerts** are a separate category, worked out from the forecast by fixed limits, and labelled as such. They are not official warnings (Open-Meteo issues none): thunderstorms, freezing rain, heavy snow, heavy rain or 30 mm or more, gusts of 75 km/h or more, 35°C or more, -15°C or less.
- Weather items carry the privacy label `public`; everything else stays `local`.
- Kernel: `src/kernel/weather.js`, settings `weatherPlace` and `weatherCache`, calls `weatherSearch`, `setWeatherPlace` and `refreshWeather`.
- Fixed while building: the hour rows rendered as `[object HTMLDivElement]`, and an inline grid style was blocked by the page's security policy (now CSS classes).
- Tests: `test/weather.test.js` (no requests without a place, only the typed name or coordinates sent, 30-minute cache, a failed update keeps the forecast, turning weather off stops requests, the alert limits) and week, day and step helpers in `test/calendar-view.test.mjs`. 83 tests.

## v0.16.0 — agents working inside project buildings (spec §22)

- Every agent with a live task on a project (running, verifying or waiting for approval) now stands inside that project's building, in the room its work belongs to, with a label saying what it is doing. Its arm moves while it works.
- The room comes from the last tool the task called, read from the kernel's audit log, never guessed:
  - `tests.run` → testing laboratory (RUNNING TESTS)
  - `fs.read`, `fs.search` → research room (READING, SEARCHING)
  - `fs.list` → architecture room (LOOKING AROUND)
  - `git.status`, `git.diff` → release room (CHECKING GIT, REVIEWING CHANGES)
  - `fs.write`, a model call, or no tool yet → a desk on the development floor (WRITING, THINKING, WORKING)
  - verifying a goal: the same room, labelled CHECKING THE GOAL
  - waiting for your approval → the meeting area, labelled WAITING FOR YOU in amber
- The development floor keeps one empty desk when nobody is working there.
- Smoke runs can set stand-in agents with `window.__liminalDebug.agents([...])` (only with `?view=`), because tasks left running are marked interrupted when the app starts.
- Fixed: clearing the building now frees the meshes inside grouped objects too.
- Tests: the workspace test checks that only live tasks are listed, with their latest tool; the interior test checks every tool-to-room mapping. 77 tests.

## v0.15.0 — calendar (spec §83)

- A Calendar tab in the console with a month grid and an agenda list, Monday-first, in local time. Previous, next and Today move by month.
- It shows only real, time-stamped records, each labelled with its category:
  - **Project milestones:** goal deadlines (due, met or missed) and the moment a goal's success criteria were verified
  - **Workflows:** upcoming runs of repeating goals, expanded from their schedule (at most 100 per goal per view, with a note when more are hidden)
  - **Agent runs:** tasks that started in the range, with their status and end time
  - **App maintenance:** backups
- Categories with no source in this app (personal and public calendars, weather alerts) are left out rather than faked, and the page says so.
- Each category can be switched off. Every item carries a privacy label (`local`: it never leaves this computer), shown on hover with its status and project.
- Conflicts are reported, never resolved: two different goals scheduled within 30 minutes of each other on the same project, and a scheduled run after its goal's deadline. A clash that repeats with the schedule is one entry with a count. Nothing is rescheduled.
- Kernel: `src/kernel/calendar.js` (`calendarEvents(k, {from, to})`, at most 400 days); console layout helpers in `src/renderer/calendar.js`.
- Tests: `test/calendar.test.js` (empty install, categories, expansion from the schedule, runs before the window skipped, cancelled goals, the 100-run cap, conflicts grouped, and the calendar leaving every schedule untouched) and `test/calendar-view.test.mjs` (month grid, DST, grouping and filters). 75 tests.

## v0.14.0 — project interiors (spec §22)

- Walk into a storefront's door on Project Row (or use "Go inside" in its E panel) to enter that project's building. Walk into the lobby's EXIT door to come back out on the pavement. A project whose folder is missing can't be entered.
- The building has the eight rooms of §22 along one hallway: lobby, development floor, architecture room, research room, testing laboratory, meeting area, documentation office and release room. The HUD names the project and the room you're in.
- Every room shows the project's real records (`src/renderer/interior.js`, from the kernel's `projectWorkspace`), with an honest empty state when there's nothing:
  - **Lobby:** name, path, active or quiet, when it was last inspected
  - **Development floor:** recent tasks with coloured status; a desk per agent working on this project now, otherwise one empty desk
  - **Architecture room:** the top-level files and folders, listed on the board and stocked on the shelves (folders as larger cartons)
  - **Research room:** what agents read or searched in this project. Only the path or search term leaves the kernel, never file contents, and never writes.
  - **Testing laboratory:** the last recorded test run, with a green or red signal light, or grey if there's no run (a timeout counts as a failure)
  - **Meeting area:** the goal board with statuses
  - **Documentation office:** the README and docs, each with its first line
  - **Release room:** branch, uncommitted changes, and the recent commits
- The building sits far off the map where the fog hides the outside. It is one shared shell, furnished for whichever project you entered. The furnishing rebuilds when kernel data changes; that reads git, so it runs at most about every 1.5 seconds.
- Notice boards use large type, because the world renders at a third of screen resolution.
- Smoke runs can step inside with `window.__liminalDebug`, which exists only when the app is started with the `?view=` parameter (`LIMINAL_VIEW`).
- Tests: `test/interior.test.mjs` covers the eight rooms, no overlaps, every room reachable from the hall, empty states, real records in each room, a timeout not counting as a pass, and the entry and exit triggers (including no bounce back in). The workspace test checks that the research data carries only read paths and never file contents. 69 tests.

## v0.13.0 — goals, part 2: recurring, conditional, deadlines (spec §7, §394, §2972, §3741)

- **Recurring goals:** repeat daily or weekly at a local time, or every N hours (`src/kernel/schedule.js`). Run times are stored in UTC with the IANA zone, so 09:00 stays 09:00 across daylight-saving changes. A time in the spring-forward gap runs at the first real instant after it. Only real system time is used.
- Each due slot is used once, never saved up as a backlog. A run still going, or a blocked goal, skips its slot with a note in the goal's history. A run repeats the stored plan; a goal never planned is planned first.
- **Autonomy level 4 now means something:** unattended scheduled runs only start at level 4 ("continuous operations"). Below that, the run is held, logged, and you get a notification. Until now level 4 behaved the same as level 3.
- **Conditional steps:** a plan step can carry `runIf: {step, contains}`. It runs only if that earlier step's answer contains the text (case-insensitive); otherwise it is marked `skipped`, which still satisfies the steps after it. Claude's planner is told about this, and typed steps can use `if 1 contains "red": fix what is red`. Verification still requires a tool-backed check.
- **Deadline reminders:** one reminder 24 hours before the deadline and one when it passes, each logged once. Finished goals get none. They use the existing notifications, so quiet hours drop the notification but the history keeps the entry.
- The app checks schedules and deadlines once a minute while it is open or in the tray (main process, `goals.tick`). Tests drive `tick(now)` with a fixed clock.
- Console → Goals has a deadline field and a repeat picker (in your local zone), and shows the next run. Each card has a "Stop repeating" button and a greyed `skipped` badge.
- Database schema 3 adds `goals.schedule`, `next_run_at` and `reminded`.
- Tests: `test/schedule.test.js` covers DST in London and New York, the gap, and validation. `test/goals2.test.js` covers conditions both ways, the level-4 hold, no stacked runs, reminders once each, and setting and clearing a schedule. There is also a notification test. Breaking either the condition check or the level-4 gate makes its test fail. 65 tests.
- Not done: walkable project interiors (§22) and a calendar view (§2985).

## v0.12.0 — modelled props (Blender)

- `scripts/blender/props.py` builds five low-poly props in Blender and exports them to `src/renderer/models/props.glb` (76 KB): the parked car, the dumpster, and the office desk, chair and monitor. Rerun it inside Blender to change them: `exec(open(r'<repo>/scripts/blender/props.py').read())`.
- `world.js` loads the GLB with three's GLTFLoader and gives every prop the world's flat PSX Lambert material, so they wobble and fog like everything else. The box stand-ins stay as the fallback until the file loads, or if it fails.
- Office desks, chairs and monitors are the modelled ones. The glowing screen and its agent label stay data-driven in code, and colliders are unchanged.
- `index.html` gains an import map for `three` (GLTFLoader imports it by name), allowed in the CSP by its exact hash. No `unsafe-inline`.
- GLTFLoader and the two helpers it imports are vendored in `src/renderer/vendor/three/` by `npm run vendor` (`npm run dist` runs it first). electron-builder drops `node_modules/*/examples` from the installer, and the packaged app showed a black screen until this was fixed. The smoke check reported no errors for that failed module load, so it can miss a broken renderer: look at the screenshot.
- Tests: `test/props.test.js` checks the GLB has the five named props at the origin, each standing on y = 0. It caught the car wheels and dumpster casters floating 1–2 cm, which are now fixed. 54 tests.

## v0.11.0 — service districts (spec §4)

- A doorway in the back room's east wall opens onto a **service corridor** (x 5..18). It leads to an **office** (x 18..28) and then a **warehouse** (x 28..44). All three are walkable, with colliders, in the same low-poly night style.
- **Office:** one desk and monitor per agent, up to 6 desks. The screen shows that agent's live state from the task records (`screenFor` in `src/renderer/districts.js`):
  - teal: working (running or verifying)
  - amber: waiting for your approval
  - dark: idle

  Agents still wait in the back room when idle and walk to a storefront when working.
- **Warehouse:** one carton per database backup, stacked on 8 pallets of 16 cartons each (`cartonLayout`). A wall sign shows the real count and the newest backup's date. Backups beyond 128 are counted on the sign as "not shown", never drawn as if present.
- The HUD names SERVICE CORRIDOR, OFFICE and WAREHOUSE. Each area has its own ambient mix, and all three count as indoors for footsteps.
- Offices and cartons are rebuilt on every kernel event, like the project row.
- Tests: `test/districts.test.mjs` covers screen state, carton layout and overflow, zone names and corridor collisions. Smoke screenshots of the corridor, office and warehouse showed no renderer errors.

## v0.10.0 — ambient audio (spec §31)

- `src/renderer/audio.js` generates every sound with Web Audio; there are no sound files. The layers:
  - fluorescent and electrical hum (60 + 120 Hz), placed at the store ceiling
  - a thinner lamp buzz, placed at the back-room lamp
  - ventilation (soft band-passed air)
  - distant traffic (slowly swelling rumble, placed far off to one side)
  - soft rain (band-limited hiss)
  - quiet footsteps on each stride (brighter on tile, duller outside)
- The hum, lamp buzz and traffic move as you turn. The mix depends on the zone (`mixFor`) and fades over about 2 seconds. Every layer is capped low, so nothing is startling.
- Settings → Sound: on/off (`audioEnabled`, on by default, as the old hum was) and volume (`audioVolume`, 50 %). Sound starts on the first click into the world (browser autoplay rule).
- This replaces the earlier fixed hum/wind, which had no off switch.
- Tests: `test/audio.test.mjs` (silence when muted, each zone's character, low caps). A smoke run built the full audio graph with no errors. The sound itself was not listened to.

## v0.9.0 — project workspace (spec §14, §22)

- **How to open it:** press E at a building and choose "Open workspace", or click "Open" in the Projects tab. It appears as the console's Workspace tab.
- **What it shows** (`src/kernel/workspace.js`, read-only, nothing invented):
  - overview
  - controls: inspect, give Claude a goal, new goal, open folder in Explorer, remove from LIMINAL
  - active agents
  - goals and their steps (the milestones)
  - build and test status: the last `tests.run` result, now written to the audit log as "passed/failed · command · exit code"
  - recent git changes: branch, uncommitted files, last 8 commits
  - tasks
  - files and docs: README, CHANGELOG and LICENSE, plus `docs/*.md` with their first lines
  - execution history: the tool calls of this project's tasks
- **Tests:** `test/workspace.test.js` uses a real git repo, an approved failing test run, docs and a goal. The smoke screenshot of this repository's own workspace showed no errors.
- **Not built:** a separate walkable interior per project (§22 rooms). The workspace is a console panel.

## v0.8.0 — background runtime and notifications (spec §26, §31)

- **Tray icon.** It shows a live status line (running, queued, awaiting approval). Its menu has Open, "Keep running when the window is closed", Notifications and Quit. Quitting while tasks run asks first; those tasks are marked interrupted, as before.
- **Closing the window closes only the 3D view.** The kernel and any running tasks keep going in the tray. This is the `runInBackground` setting, on by default; turn it off and closing the window quits.
- **One copy at a time.** Opening the app again brings up the running copy.
- **Start with Windows** (`startWithWindows`, off by default): the installed app registers itself with `--hidden` and starts in the tray. Agents never start on their own.
- **Windows notifications** (`src/main/notify.js`): an approval is needed, a Claude task finished or failed, a goal is done or blocked, a connection test failed. Goal steps don't notify one by one. They can be switched off and silenced during quiet hours (`quietHours`, e.g. `22-7`).
- **Verified:** `test/notify.test.js` covers quiet hours across midnight and which events notify. In a live run, closing the window left the app running with no window, and a second launch exited and reopened the first copy's window.
- **Not verified:** a notification has not been seen on screen, and start-with-Windows has not been tried with the installed app. Audio (§31) is not built.

## v0.7.0 — goals in the world (spec §14)

- Each storefront on Project Row shows its latest non-cancelled goal as a construction site in front of it (`world.js` `buildSite`). The stage comes from `src/renderer/construction.js` `stageFor`, using only recorded state: draft or planning means survey stakes and a planning board; active goals go from foundation (0 steps done) to frame (under half) to walls with scaffolding (half or more); verifying means an enclosed building under inspection; done means a finished building with a lit window and no fence. A blocked goal keeps the stage it really reached and gets red barriers, a red work light and a "BLOCKED · NEEDS REPLAN" sign. Nothing advances with time.
- Every agent has its own figure: the Inspector (teal shirt) and Claude (rust shirt). Each stands in the back room when idle and at its project's door when working. Storefront signs now say "AGENT WORKING" instead of "AGENT INSPECTING".
- Tests: `test/construction.test.mjs` (stage mapping, maintenance state, choice of goal). Smoke screenshots with seeded goals at every stage showed no errors.

## v0.6.0 — goals and plans (spec §7)

| Spec §7 item | Where | Evidence |
|---|---|---|
| Goal record: ID, description, outcome, success criteria, priority, optional deadline, project, plan, state, history, evidence | migration 2 (`goals` table; `tasks.goal_id`, `tasks.depends_on`), `src/kernel/goals.js` | test "the schema is at version 2 with goal columns on tasks" |
| Goals become task graphs: sequential, parallel and dependent steps | `Goals.plan` → Claude writes `{steps:[{title, instruction, dependsOn}]}`, or you type steps (run in order); steps wait as `blocked` until their dependencies are done | test "a goal is planned into a dependency graph…": the two branches start after step 1, the join after both |
| Replan when blocked | a failed, cancelled or interrupted step blocks the goal and cancels the steps waiting on it; "Replan with Claude" plans again, told what is already done | test "a failing step blocks the goal…" |
| Never complete on an agent's word | after the last step, a separate verify task checks the criteria with tools; the goal is done only if it answers `met: true` **and** made at least one successful tool call | test "an agent saying met without any tool evidence does not complete the goal" |
| UI | console Goals tab: create (title, outcome, criteria, priority, project, optional steps), plan/replan, cancel; steps with status and dependencies; latest history; evidence | smoke screenshot |

Not built yet from §7: conditional, recurring and long-running tasks; deadlines are stored but not acted on; assigning specific agents (every step uses the Claude agent).

## v0.5.0 — run the agent on your Claude plan (default)

Settings → "How the Claude agent connects" has two modes:

- **My Claude plan (Pro, Max…) through Claude Code** (default). LIMINAL runs the user's own, unmodified Claude Code (`claude.exe`, found on PATH or in `%USERPROFILE%\.local\bin`), which the user signs in to themselves (`claude` once in a terminal). Anthropic's terms allow this: users may sign in to the unmodified Claude Code binary with their own subscription. They do not allow an app to offer claude.ai login itself or reuse plan credentials, so LIMINAL never reads, stores or passes that login. Each step is one `claude -p --output-format json --tools "" --strict-mcp-config --no-session-persistence --max-turns 1 --system-prompt …` call. Claude Code's own tools and MCP servers are off, and the model answers with one JSON decision (a tool call or an answer) that LIMINAL carries out through the broker. Approvals, autonomy levels, the audit trail, the step limit and the token budget all apply. `ANTHROPIC_API_KEY` is removed from the child's environment so the plan, not a key, is used. Runs count against the plan's usage limits.
- **Anthropic API key** (milestone 3): billed separately via the Claude Console.

Verified: 36 tests (`test/claudecode.test.js` uses a fake runner), and one real call through Claude Code 2.1.337 on this machine: signed in, answered on claude-opus-5-5, about 2.4k tokens.

## v0.4.0 — more brokered tools and a token budget

| Tool | Category | Notes |
|---|---|---|
| `fs.search` | read | literal text search; skips hidden folders, node_modules and symlinks; 100 matches / 2,000 files max |
| `git.diff` | read | uncommitted changes vs HEAD; runs with `--no-ext-diff --no-textconv` so a repository's config cannot make it run programs |
| `tests.run` | shell | runs one of four fixed commands (npm test, python -m pytest, cargo test, go test) detected from project files; refused below level 3, always asks at 3–4 |

The Claude agent can use all seven tools. New setting `maxTaskTokens` (default 300,000): a task that passes it is stopped before its next model call; a final answer already received is kept. Tests: `test/tools.test.js` plus a budget test (31 tests in total).

## Milestone 3 — Claude connected (done, v0.3.0)

| Requirement | Where | Evidence |
|---|---|---|
| Provider registry (§11) | `src/kernel/providers.js` (Anthropic) | credential source, model, effort and last test shown in Settings and Overview |
| Key storage outside the database | `main.js` `fileSecrets`: Electron `safeStorage` (Windows DPAPI) → `data/credentials.json` | test "the API key stays out of the database, events and audit"; smoke run: the file holds only ciphertext |
| Free connection test | `Providers.test()` → `models.retrieve` | smoke run: no credentials and a rejected key both give a readable message |
| Model-backed agent through the broker | `src/kernel/agent.js` (manual tool loop, strict tool schemas) | tests: tool loop + audit, approval wait/finish, denied/invalid calls, refusal, step limit, missing credentials, cancel |
| Settings | `model` (claude-opus-5-5), `effort` (medium), `maxAgentSteps` (12) | console Settings |
| UI | Projects tab "Give the Claude agent a goal"; Tasks tab shows the answer, tokens and evidence | smoke screenshot of Settings |

## Milestone 2 — P0 core (done, v0.2.0)

| P0 requirement | Where | Evidence |
|---|---|---|
| Secure desktop shell | `src/main/main.js`, `preload.js` | context isolation, sandbox, CSP, no navigation; renderer can call only the whitelisted `API` methods |
| Local persistence with migrations (§28) | `src/kernel/db.js` (built-in `node:sqlite`, WAL) | test "migrations apply once and reopen cleanly"; refuses databases from a newer schema |
| Settings (§26) | `kernel.js` `SETTINGS` | test "settings are validated and persisted"; console Settings tab |
| Project registry (§13) | `kernel.js` add / remove / import / `resolveInProject` | test "project registry rejects bad paths and keeps tools inside the project" |
| Tool registry + broker (§12) | `src/kernel/broker.js`: `fs.list`, `fs.read`, `git.status`, `fs.write` | validation, timeouts and per-call audit; tests "broker denies, audits and asks for approval" |
| Autonomy levels and approvals (§10) | `broker.js` `POLICY` | test "autonomy policy matrix"; console Approvals tab |
| Audit trail and event log (§6, §30) | `execution_logs`, `events` tables | every tool call and state change is stored; console Audit and Events tabs |
| Agent and task lifecycle (§7, §8) | `src/kernel/tasks.js` | queue, concurrency limit, cancel, failure isolation, restart recovery (tests) |
| One verified agent workflow | Inspector: observe → plan → act → verify → learn | tests; live run on `E:\claude\MULTIVERSE` found Python, its README and branch `main` |
| Backup / restore (§28) | `src/kernel/backup.js` (`VACUUM INTO`) | test "backup and restore round-trip, with a safety backup first" |
| Windows packaging (§27) | `npm run dist` (electron-builder) | `dist\LIMINAL OS Setup 0.2.0.exe` (118 MB), `dist\LIMINAL OS-0.2.0-portable.exe` (106 MB); packaged exe smoke run: 0 errors |
| World shows real state (§0, §8) | `world.js` `buildProjectRow`, `placeAgent` | storefront per registered project; sign shows the last task's state; the Inspector figure stands in the back room when idle and at the project's door while working |

### Decisions

- **Plain JavaScript instead of React/TypeScript/Vite (spec §26).** The kernel lives in the main process, where the UI framework makes no difference. The console is ~250 lines of DOM code. Revisit when the UI grows (workflow builder, dashboards).
- **Claude goes through the broker, not around it.** The agent's four tools map 1:1 to broker tools, so autonomy levels, approvals and the audit trail apply unchanged. Every model call is audited as `model.call` with the model that answered and token counts. The Inspector stays rule-based.
- **File contents are untrusted.** The agent's system prompt says to treat what it reads as data and to report embedded instructions instead of following them.
- **Server-side fallbacks are on** (`server-side-fallback-2026-07-01`, `fallbacks: "default"`): an overloaded model may be answered by a fallback; the audit row records which.
- **Credentials:** a stored key wins; otherwise the SDK's own lookup (`ANTHROPIC_API_KEY`, or an `ant auth login` profile). The key never reaches the renderer, events or logs, and is not in backups.
- **Agents never start on their own.** Tasks that were running when the app closed are marked `interrupted`, not resumed.
- **Autonomy policy.** Level 0–1: read only. Level 2 (default): changes ask first. Level 3–4: writes inside a project are allowed; delete, shell and network ask first. No delete, shell or network tools exist yet.
- **Approval rows keep the project and agent**, so an approved call runs in the same scope it was requested in.

## Commands

- `npm start` — run from source
- `npm test` — 90 tests (kernel, broker, tasks, goals, backups, Claude agent loop with scripted fake models, collision, folder scan)
- `npm run dist` — build the installer and portable exe into `dist\`
- `npm run icon` — redraw `build/icon.png`
- Smoke run (PowerShell), with throwaway data: `$env:LIMINAL_DATA="$env:TEMP\liminal-smoke"; $env:LIMINAL_SMOKE="$PWD\smoke.png"; npx electron .`

Data lives in `%APPDATA%\LIMINAL OS\data` (`liminal.db`, `backups\`, and `credentials.json`, which is encrypted and not included in backups). Uninstalling keeps it.

## Next (in order)

1. A live swarm and a live write with approval (needs your OK); word-by-word replies.
2. Connecting a personal calendar (§83); official weather warnings outside the US (no free source used yet).
3. Free-form shell commands with approval (fixed test commands, git diff and search are done).
4. Code signing and update checks; release notes.
5. World: more agents.

## Known gaps and risks

- The installer is unsigned, so Windows SmartScreen will warn on first run.
- The agent figure is dark in the night scene and hard to see from far away.
- Level 4 behaves like level 3; long-running limits (§10) are not built.
- No performance budget measured yet.
- One live run so far (2026-12-07): a read-only chat turn on the user's plan through Claude Code, about this repository. It read src/kernel/swarm.js through the broker and answered correctly in 14 s (2 model calls, about 13,500 input and 430 output tokens). Writes, approvals and swarms have not run live yet.
- Tasks still queued when the app closes stay queued after a restart until another task starts (agents never start on their own at launch), so a swarm with queued members waits until then.
