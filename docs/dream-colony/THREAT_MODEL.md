# Dream Colony threat model (M0, revisited each milestone)

Scope: the AI harness (`src/harness/`), its providers, tools and stores, the desktop IPC around it, and the headless server. Method: list what is worth protecting, who can reach it, how, and what stops it. Each mitigation names the test that pins it once it exists.

## Assets

1. The user's files outside a project workspace.
2. Credentials: provider API keys, the headless API token, the user's Claude Code sign-in.
3. Money: paid API usage.
4. Integrity of the record: tasks, steps, approvals, events and memories must show what really happened.
5. Availability of the machine (CPU, memory, disk), especially on a Raspberry Pi.

## Actors and entry points

| Actor | Entry point |
|---|---|
| The user | Window (IPC), headless CLI, headless HTTP API |
| A model (local or remote) | Its replies: text and tool calls |
| Content the model reads | Workspace files, memories, documents, plugin data, tool results |
| Another local process | The headless API port on loopback, files in the profile |
| The network | Only what a provider adapter contacts |

## Threats and mitigations

| # | Threat | Mitigation |
|---|---|---|
| T1 | Prompt injection in a file or memory makes the model call a harmful tool | Tools are risk-rated; every `write` call needs an approval bound to that exact call; no shell tool without OS isolation; retrieved text is passed as quoted data and the system prompt says it is never instructions |
| T2 | Path traversal or symlink escape from a workspace | Real-path containment check on every file tool; absolute paths, `..`, NUL and symlinks refused; size caps |
| T3 | Approval reuse: an approval granted for one call executes another | Approval row holds the task, step and a SHA-256 of the tool name and canonical arguments; single use; void when the task is cancelled or fails |
| T4 | Runaway loop or spawning burns tokens, money or CPU | Step, token, cost and wall-clock limits per task; bounded concurrency; delegation depth and fan-out caps; Stop All |
| T5 | Credential leak into the database, events, memory, logs or a model | Keys only from environment variables named in config; redaction of known key shapes in stored tool output; never sent to a model |
| T6 | Another local process drives the headless API | Loopback bind only; 256-bit bearer token in a 0600 file; constant-time compare; no CORS; refuses non-loopback binds unless explicitly configured |
| T7 | A remote endpoint over plain HTTP, or an accidental cloud route | Non-loopback endpoints must be `https` and explicitly allowed; Ollama route is loopback only; no automatic fallback between providers |
| T8 | A forged record: UI shows work that did not happen | All state changes go through typed, validated events; the scripted provider is labelled everywhere; simulation stays labelled |
| T9 | Crash mid-task repeats a tool call | Each step is persisted before execution; recovery resumes from the last stored step and never replays an executed call |
| T10 | Untrusted plugin code | Data-only packs today; executable plugins only with declared permissions and isolation (M9); denied otherwise |
| T12 | An automated workflow runs away or launders injected text into orders | Workflows from templates or imports with a schedule or trigger start switched off; schedules never backfill or pile up (a busy run skips with an event); nothing automatic fires while dispatch is stopped; a workflow's own tasks never fire a trigger, so workflows cannot set each other off; retries are capped at 3 with back-off; an earlier step's report or the run input reaches a later goal only fenced as quoted data; every agent step is an ordinary task with T1 and T4 limits, and approval steps wait for the user |
| T11 | Renderer compromise reaches the harness | Sandboxed renderer, context isolation, single allowlisted IPC channel with sender and frame checks, argument validation in the harness itself |
| T13 | Development tools (M8) run commands or reach Git beyond the project | Agents get no free command: only `run_check` by name, for a check the user defined and confirmed in a native dialog that shows the exact command; each run waits for approval unless the user turned asking off for that check, and an approval is refused if the check changed after it was asked; the program is found on the system PATH, never in the workspace; scrubbed environment, time limit, capped and masked output; at most 4 running; Stop All stops them. The window and the API can only run, stop or remove a confirmed check, never define one. Git runs with explicit git-dir and work-tree, hooks off, no remote, no credential helper and `protocol.allow=never`; an imported copy loses its remotes; work leaves only as a patch file the user saves. Checks are not a sandbox, and the window says so (`test/harness-devtools.test.js`) |
| T14 | A third-party plugin (M9) escapes, changes after review, or steers agents | Plugin code is WebAssembly only, refused before it runs if it has any import or a memory without a 16 MB maximum; each call runs in a child process under Node's permission model reading only the host file (the host refuses to run if the model is not in force), with a time limit, capped input and output, at most 2 at once and Stop All. Node's permission model has no network scope; the module cannot open a socket because it has no imports. Install takes only the fingerprint the user reviewed; installed files are rechecked before each run and on turn-on; an update asking for more permissions installs off. Every agent call waits for approval, bound to the plugin's fingerprint; a file argument stays in the workspace; results reach the model labelled as third-party data. Profession instructions (at most 1000 characters) are labelled in the system prompt and placed below the rules. Themes are checked colours set as CSS variables, nothing more. The renderer installs only a catalog plugin by the reviewed fingerprint; a folder plugin needs a native confirmation in the main process; the API can only read and turn off (`test/harness-plugins.test.js`) |
| T15 | A worker link (M10) exposes the colony on the network, lets a stranger join, or lets a worker reach further than a model call | The link is off until the user opens it; it binds one address, never every interface, and a non-loopback address needs a native confirmation in the main process (the renderer can only open 127.0.0.1; the local API cannot open the link). TLS 1.2 with a pre-shared key per worker (ECDHE-PSK-CHACHA20-POLY1305): no PSK, no session. Worker keys are HMAC-derived from a 0600 secret file in the world and never stored; a join code is one-time, expires in 10 minutes, lives only in memory, and at most 4 are pending. Frames are size-capped and a connection must say hello within a time limit. Revoke drops the connection and the key at once. A worker receives one model turn and returns text and tool requests; tools, files, approvals and budgets stay in the colony. Only Ollama on the worker's own loopback, its own Claude Code CLI and the scripted demo run on workers: an OpenAI-compatible endpoint is refused so a colony cannot make a worker fetch an address it chooses. The worker's identity (a random id) travels before encryption; a worker sees the conversation it is given (`test/harness-workers.test.js`) |

## Out of scope until isolation exists

Agents running arbitrary commands, installing packages, network tools for agents, and publishing anywhere. These are denied, not approximated. Since M8 the user can define named checks (T13); agents can only ask to run those.
