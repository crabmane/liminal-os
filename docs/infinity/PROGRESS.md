# Project Infinity: progress

<!-- Made by scripts/infinity-manifest.js from MANIFEST.json. Do not edit by hand. -->

Updated 2026-12-29. **45.6%** of the 289 features the directive asks for, and 44.1% with the 21 optional experiments counted.

A feature counts by its value, and inside it each acceptance criterion counts by its weight. A criterion is met only with a named proof. The number does not count pull requests or lines.

How far a proof goes: **source tests** ran the code without a window; **real window** drove the Electron window on a hosted or container machine; **packaged app** did the same to the built package; **a person's device** was seen on real hardware. A build that succeeded is none of these.

## By area

| Area | Done | implemented | partial | missing | experimental | blocked | deprecated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2. Universal Command Center | 48% | 4 | 6 | 5 |  |  |  |
| 3. Adaptive local AI | 47% | 3 | 12 | 3 |  |  |  |
| 4. Agent civilization | 63% | 6 | 9 |  |  |  |  |
| 5. Memory palace and knowledge graph | 39% | 3 | 6 | 5 |  |  |  |
| 6. Visual automation factory | 48% | 5 | 7 | 4 |  | 1 |  |
| 7. Home lab and distributed computing | 33% | 3 | 5 | 11 |  |  |  |
| 8. Digital twin of the computer | 37% | 1 | 6 | 4 |  |  |  |
| 9. Personal time machine | 30% | 2 | 8 | 3 |  |  |  |
| 10. Security operations center | 53% | 3 | 12 | 1 |  | 1 |  |
| 11. Dream internet | 8% |  | 3 | 11 |  |  |  |
| 12. Creative production district | 10% |  | 7 | 11 |  |  |  |
| 13. Procedural world engine | 66% | 10 | 12 |  |  |  |  |
| 14. Environmental intelligence | 76% | 8 | 5 |  |  |  |  |
| 15. Customization engine | 55% | 5 | 6 | 4 |  |  |  |
| 16. Accessibility | 51% | 3 | 11 | 1 |  |  |  |
| 17. Personal cloud | 19% |  | 6 | 6 |  |  |  |
| 18. Plugin marketplace and SDK | 72% | 6 | 4 | 1 |  |  |  |
| 19. Self-healing and reliability | 31% |  | 10 | 4 |  |  |  |
| 20. Performance and hardware | 72% | 8 | 7 | 1 |  |  |  |
| 21. Experimental integrations | 18% |  | 11 | 10 |  |  |  |

## By phase

| Phase | Features | Done |
| --- | ---: | ---: |
| 2. Security, reliability, backups and performance | 54 | 43% |
| 3. Command center, AI runtime and knowledge graph | 47 | 45% |
| 4. Agents, automation and distributed computing | 62 | 46% |
| 5. Personal cloud, creative studio and integrations | 44 | 12% |
| 6. Worlds, graphics, accessibility and customization | 65 | 61% |
| 7. Plugin SDK and experimental integrations | 32 | 38% |
| 8. Cross-platform testing, documentation and release preparation | 6 | 80% |

## Hosted checks behind these proofs

| Machine | Main at a901ecf |
| --- | --- |
| Linux x64 | passed |
| Linux ARM64 | passed |
| Windows x64 | passed |
| macOS Intel | passed |
| macOS Apple silicon | no machine had taken the job when this was written |

## 2. Universal Command Center

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Natural-language commands | partial | 58% | source tests | Station Finder previews four exact local open-panel phrases; an explicit confirmation opens only a catalogued panel. | General language matching and commands that change state (including pause dispatch). |  |
| Application launching | partial | 55% | source tests | The Station Finder (Ctrl/Cmd K) and Station Desktop open the app's own panels. | Launching other programs installed on the computer. |  |
| Universal file search | partial | 25% | source tests | Agents can search text lines inside one project folder; the person has no file search screen. | A user search by file name and content across folders they choose. |  |
| Semantic document search | partial | 25% | source tests | Imported documents are stored as memories and searched by keyword (SQLite FTS5) only. | Search by meaning; there is no embedding or vector index. |  |
| Clipboard history | missing | 0% | nothing yet | Nothing reads or keeps the clipboard. | An opt-in history with recall and clear. |  |
| Calculator and unit conversions | implemented | 100% | source tests | Station Finder previews bounded local arithmetic and compatible length, mass, temperature and data conversions; explicit = prefix never navigates. | nothing |  |
| System controls | missing | 0% | nothing yet | Only the app's own display and sound can be changed. | Volume, brightness, power or similar controls of the computer. |  |
| Agent management | implemented | 100% | source tests | Command Mode adds and edits agents, queues and cancels tasks, and approves or denies writes. | nothing |  |
| Workflow execution | implemented | 100% | source tests | The Automation Plant runs saved workflows now or on a schedule and shows each run's recorded state. | nothing |  |
| Browser tab search through supported integrations | missing | 0% | nothing yet | There is no browser integration. | A supported browser bridge and a tab search. |  |
| Custom commands and keyboard shortcuts | partial | 20% | source tests | City walking keys can be remapped; app shortcuts are fixed and listed. | Remapping app shortcuts and defining custom commands. |  |
| Voice commands | missing | 0% | nothing yet | There is no voice input; the window denies every permission, including the microphone (src/desktop/main.js:651). | Microphone consent, local speech recognition and mapping to actions. |  |
| Context-sensitive actions | partial | 30% | source tests | A selected district, crew member or city door offers its own buttons. | The command center offers no actions on a result or on the current screen. |  |
| Local and remote computer controls | missing | 0% | nothing yet | Nothing controls a computer; the Server Room only reads this one and enrolled workers only run model calls. | Actions on this computer or a paired one, such as sleep, lock or opening a program. |  |
| Every major function reachable without walking the virtual world | implemented | 100% | source tests | Every panel has a button under a district, and the Station Finder and the station desktop are made from the same list of all panels. | nothing |  |

## 3. Adaptive local AI

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Ollama provider | implemented | 100% | source tests | Agents chat and call tools through Ollama on this computer only; installed models are listed and checked. | nothing |  |
| llama.cpp provider | partial | 71% | source tests | A llama.cpp server on this computer is used through the OpenAI-compatible adapter; tested only against fake servers. | Not shown yet: A health check lists the server's models. |  |
| OpenAI provider | partial | 38% | source tests | OpenAI's API can be set as an OpenAI-compatible endpoint from the command line or API with a key variable. | The window cannot set it up, the api.openai.com request branch has no test, and it was never called for real. |  |
| Anthropic Claude provider | partial | 40% | source tests | Claude works through the owner's Claude Code sign-in; only the 2D Godot edition calls the Anthropic API with a key. | The Electron harness has no Anthropic API adapter. |  |
| Google Gemini provider | missing | 0% | nothing yet | No code names Gemini; the compatible adapter might be pointed at Google's compatible address from the command line, never tried. | A Gemini adapter or tested preset, key variable, health check and docs. |  |
| OpenAI-compatible endpoints | implemented | 100% | source tests | Loopback endpoints from the window, remote https ones from the command line, with tools, reply caps and health checks. | nothing |  |
| User-configured remote inference servers | partial | 72% | source tests | Remote https endpoints with a key variable work from the command line; enrolled worker machines run Ollama over an encrypted link. | No screen to add a remote endpoint; a server without a key, or plain http on the home network, is refused by design. |  |
| Local image, speech and embedding models | missing | 0% | nothing yet | Nothing generates images, handles speech or makes embeddings; an embedding-only Ollama model is just marked as unable to chat. | Adapters, settings and screens for all three kinds. |  |
| Automatic detection of CPU, GPU, VRAM, RAM, storage, backends, thermal and power limits | partial | 0% | nothing yet | The Server Room shows architecture, threads, memory, GPU maker, VRAM on NVIDIA and Linux AMD, and free disk. | No acceleration backend or GPU capability detection, no temperature or power limits in the app, no VRAM on Intel, Apple or Windows AMD. |  |
| Recommended models, quantization and context size | partial | 36% | source tests | Each installed Ollama model gets a fit verdict, a memory estimate and the context that free memory allows. | Nothing recommends a model to get or a quantization, and the context figure is not applied to agent calls. |  |
| Model routing | partial | 27% | source tests | Each agent has the model the owner chose, plus an ordered fallback list. | Nothing chooses a model by task, capability, cost, latency or privacy. |  |
| Provider fallback | partial | 81% | source tests | Up to three owner-chosen fallbacks are used only when a model cannot be reached, and each move is recorded. | Not shown yet: The Model Lab shows routes and moved calls. |  |
| Token budgeting | implemented | 100% | source tests | Per-task budgets shared with sub-tasks, a reply cap near the limit, and owner spending limits that pause work. | nothing |  |
| Inference queues | partial | 40% | source tests | Tasks queue by priority, one per agent and two at once by default; workers have their own slots. | No queue per model server, chat calls bypass it, and no screen shows or sets the concurrency. |  |
| Inference caching | missing | 0% | nothing yet | No model reply, embedding or prompt prefix is cached by the app. | A cache with a key, expiry, clear control and honest token accounting. |  |
| Model benchmarking | partial | 33% | source tests | The Server Room times one short prompt on an installed Ollama model when asked. | Results are not saved or compared, there is no quality score, and only Ollama is measured. |  |
| Offline operation | partial | 55% | real window | The app, its worlds and local models work with no internet, and the window test records no outbound request. | Not shown yet: A real workflow runs offline in an isolated world. |  |
| Never download a large model without approval | partial | 0% | nothing yet | The app has no model download path; its Ollama client only lists, shows and chats. | Not shown yet: Choosing an absent model fails and downloads nothing.; A test fails if any call to a model download route is added. |  |

## 4. Agent civilization

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Persistent identities | implemented | 100% | source tests | Each agent has a lasting ID, name and avatar that survive restart, dismissal, rehire, backup and a move between editions. | nothing |  |
| Roles and responsibilities | partial | 30% | source tests | Agents have a profession, one of 16 classes, a title, a department and a lead. | No record of what each role is responsible for, no role templates or positions, and work is not routed by role. |  |
| Working schedules | partial | 18% | source tests | Workflows can run on a schedule, and idle agents are drawn on a labelled simulated day. | No per-agent working hours that hold or release its queue. |  |
| Specialized skills | partial | 18% | source tests | A profession focus line and owner instructions reach the model; classes are descriptive; a checked skill registry sits apart in the Scout panel. | No saved skills assigned to an agent and used by the runner; the registry is in memory only. |  |
| Permission boundaries | implemented | 100% | source tests | Six autonomy levels, suspension, call-bound approvals, workspace-only files and no shell tool are enforced in the runner. | nothing |  |
| Long-term memory | implemented | 100% | source tests | Agent, department, project and colony memory with keyword search, versions, approval to save, and recall at task start. | nothing |  |
| Task queues | implemented | 100% | source tests | One task per agent, by priority then age, with a board, Stop All and recovery after restart. | nothing |  |
| Performance metrics | partial | 0% | nothing yet | Per agent counts of done, failed and open tasks, tokens and model time, plus experience counted from recorded work. | Not shown yet: The window shows each agent's done, failed, tokens and model time from the record; Experience counts only real finished, approved and checked work |  |
| Resource budgets | implemented | 100% | source tests | Each task has step, token and time caps, and the owner sets token limits per agent, department or organization that pause work. | nothing |  |
| Inter-agent communication | partial | 36% | source tests | An agent can delegate a sub-task and get its report, and plan steps receive earlier reports. | No messages between peers, no shared thread and no inbox an agent can read or write. |  |
| Escalation procedures | partial | 25% | source tests | Waiting approvals sit in one queue with their waiting time, and paused or blocked tasks say why. | An agent cannot raise a question or blocker, and no rule escalates a stuck or failed task to a lead or the owner. |  |
| Collaborative project workspaces | partial | 45% | source tests | All agents of a project share one workspace folder with a repository, approved writes and project memory. | No view of who is working on what file, and no test with two agents on one file. |  |
| Functional departments (engineering, research, cybersecurity, finance, administration, creative, QA, infrastructure) | partial | 25% | source tests | The owner can make up to 12 named departments, and several functions have their own screens (Lab, Treasury, Ledger, Server Room, Approvals). | The eight departments are not set up with roles, queues and tools; creative studios are only on PR 273. |  |
| Agents do real authorized work | implemented | 100% | source tests | Agents call real models, write files after approval, commit and run owner-defined checks. | nothing |  |
| Real activity shown: animations, occupancy, equipment use, environment changes | partial | 75% | source tests | Agents sit, wait or stand by recorded state, buildings light windows and signs, and the station map moves crew. | Room equipment does not change with the work it stands for. |  |

## 5. Memory palace and knowledge graph

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Semantic search | missing | 0% | nothing yet | Only keyword search (SQLite FTS5 with word stemming) over memories and document parts; the code says there is no meaning-based search. | No embeddings and no search by meaning. |  |
| Document ingestion | partial | 45% | source tests | You can paste text or name a text file in a project workspace (up to 1 MB); it is split into parts, masked for secrets and put on a shelf. | No file picker, no PDF, Office or web page files, and no folder import. |  |
| OCR where appropriate | missing | 0% | nothing yet | Nothing reads text from images or scanned pages. | No OCR at all. |  |
| Local vector databases | missing | 0% | nothing yet | No vectors are stored anywhere. | No vector store or index. |  |
| Knowledge graphs | missing | 0% | nothing yet | There is no graph; a city building is named Knowledge Graph Room but opens the library. | No entities, links or graph view. |  |
| Conversation indexing | partial | 18% | source tests | Finished task reports are filed as searchable memories, and crew chat keeps the last 40 lines per avatar. | Chat lines and task messages are not indexed or searchable. |  |
| Project relationships | partial | 36% | source tests | Tasks, plans, memories, documents and organization records can each belong to one project. | No links between projects and no view of what relates to a project. |  |
| Source citations | implemented | 100% | source tests | Every memory says where it came from, each version has a copyable fingerprinted citation, and each task records which memories it was given. | nothing |  |
| Memory expiration | implemented | 100% | source tests | The user sets how many days each source is kept, per layer or everywhere, and due memories are really deleted when a world opens, after a task or on request. | nothing |  |
| Version history | implemented | 100% | source tests | Edits keep earlier memory versions and the last five document wordings, and both can be read on screen. | nothing |  |
| Duplicate detection | partial | 86% | source tests | The Memory Archive lists each group of equal notes first and removes only the copies it listed; library documents are never merged. | Near duplicates are not listed. |  |
| User-controlled memory deletion | partial | 33% | source tests | The user can delete one memory or a document, with its versions and search entry. | Clearing a whole layer has no button, and titles and copies stay in the event log, task messages and database file. |  |
| Encrypted storage | missing | 0% | nothing yet | Memories and documents are stored as plain text in harness.db; only single receipt exports are encrypted. | No encryption at rest. |  |
| Libraries, archives, cabinets, shelves and laboratories where each physical thing is a stored thing | partial | 16% | source tests | Archive and library places open the memory screens, the city shows the number of memories, and city search sends you to the library for a document. | No book, cabinet, shelf or laboratory object stands for a particular stored thing. |  |

## 6. Visual automation factory

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Node-based editor | partial | 25% | source tests | Stations are edited by form and drawn as a read-only machine map; a separate card editor covers one fixed demo recipe. | No canvas where nodes are placed, dragged and connected. |  |
| Scheduled tasks | implemented | 100% | source tests | Workflows run every N minutes, daily or by cron while the app runs, and missed times run once. | nothing |  |
| File events | missing | 0% | nothing yet | The only event trigger is a finished task in the project. | No trigger when a file is added or changed. |  |
| Webhooks | missing | 0% | nothing yet | A local program with the API token can start a run, but there is no webhook trigger. | No signed webhook receiver or outgoing webhook. |  |
| API requests | missing | 0% | nothing yet | Workflows have no step that calls an API; the app's own API only takes requests. | No outbound request step with an owner-fixed address, key from an environment variable and a logged response. |  |
| Conditional logic | implemented | 100% | source tests | Condition stations test contains, succeeded or failed, and later steps run on yes or no. | nothing |  |
| Agent workflows | implemented | 100% | source tests | Workflow agent steps are ordinary tasks with approvals, budgets, parallel branches and reports passed on. | nothing |  |
| Email integrations | partial | 0% | nothing yet | Agents can draft text on the Sales Floor; nothing is sent or received. | No mail account, send step or incoming-mail trigger. |  |
| Database operations | missing | 0% | nothing yet | No workflow step reads or writes a user database. | No database step. |  |
| Local scripts | implemented | 100% | source tests | A check step runs an owner-defined command in the project, optionally asking first; it is not sandboxed. | nothing |  |
| Browser automation through authorized tools | blocked | 0% | nothing yet | Nothing drives a browser. | Needs the owner's decision: agents have no internet tool and the app takes no runtime packages. |  |
| Human approval checkpoints | implemented | 100% | source tests | Approval steps hold a run until the owner approves or denies; no agent can decide. | nothing |  |
| Retry and recovery | partial | 69% | source tests | Agent steps retry with back-off, runs survive restart, and a past layout can be recovered as a new workflow. | Check and commit steps do not retry, and a failed run cannot resume from the failed step. |  |
| Execution logs | partial | 55% | source tests | Every run and step is stored with status, output, errors, attempts and events, and shown in the plant. | Not shown yet: The window opens a past run's details |  |
| Dry-run simulation | partial | 0% | nothing yet | Only the two fixed demo recipe systems preview their scope; real automation workflows have no dry run. | No simulation of an automation workflow that shows the path, agents, approvals and writes without running them. |  |
| Reusable workflow templates | partial | 45% | source tests | Built-in and plugin templates can be picked, and workflows are exported and imported. | A workflow cannot be saved as a template, and no test writes and reads the exported file. |  |
| Active workflows shown as machinery, conveyors and industrial buildings | partial | 45% | real window | The Automation Plant draws a run as machines and belts that move only when recorded work flows. | City and map industrial buildings do not show which workflows are running. |  |

## 7. Home lab and distributed computing

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Docker and Podman interface | missing | 0% | nothing yet | Nothing in the app talks to Docker or Podman. | No container list, status or actions. |  |
| Proxmox interface | missing | 0% | nothing yet | Nothing. | No Proxmox client or screen. |  |
| Kubernetes interface | missing | 0% | nothing yet | Nothing. | No cluster client or screen. |  |
| Raspberry Pi interface | partial | 60% | source tests | A Pi can run the arm64 app or join as a model worker over the encrypted link, but this has not been tried on a real Pi. | No real Pi run and no Pi readings such as temperature. |  |
| SSH interface | missing | 0% | nothing yet | Nothing; SSH appears only in comments about the Pi installer. | No SSH connection, host list or remote command. |  |
| Tailscale interface | missing | 0% | nothing yet | There is no Tailscale interface; the worker link lists every local adapter address, so a tailnet address should be selectable, but no test shows it. | No tailnet status, peer list or documented path. |  |
| WireGuard interface | missing | 0% | nothing yet | No WireGuard support beyond binding the worker link to a local adapter address. | No tunnel status or setup. |  |
| Home Assistant interface | missing | 0% | nothing yet | Nothing. | No Home Assistant client, entity list or actions. |  |
| Network-attached storage interface | missing | 0% | nothing yet | A backup folder can be picked in a system dialog, but the app knows nothing about network storage. | No NAS list, free space, health or scheduled copy. |  |
| Local inference servers | implemented | 100% | source tests | Agents run on Ollama or an OpenAI-compatible server, and the Server Room lists installed Ollama models, checks fit and measures speed. | nothing |  |
| GitHub Actions interface | missing | 0% | nothing yet | The repository uses Actions for its own builds, but the app has no screen or client for it. | No run list, logs or triggering from the app. |  |
| Prometheus and Grafana | missing | 0% | nothing yet | Nothing exports or reads metrics in these formats. | No metrics endpoint, no Prometheus queries, no Grafana link or dashboard. |  |
| Connect authorized computers and distribute AI workloads | implemented | 100% | source tests | The Relay Tower enrolls worker computers with a one-time code and sends agents' model calls to the least busy one over an encrypted link. | nothing |  |
| Real CPU, GPU, RAM, network, storage, power and temperature readings | partial | 56% | source tests | The Server Room shows load average (none on Windows), memory, the app's processes, graphics cards on NVIDIA and AMD Linux, and free space on one disk. | No network, power or temperature readings, no processor use on Windows, no other disks. |  |
| Service management | missing | 0% | nothing yet | There is no list or control of system or home lab services. | No service status, start, stop or restart. |  |
| Backup scheduling | partial | 38% | source tests | A person can make a verified world backup by hand and restore it into a new profile; workspace files are not included. | No schedule, rotation or reminder. |  |
| Remote diagnostics | partial | 0% | nothing yet | The Relay Tower shows each worker's system, models, load, free memory, last seen time and job errors. | No worker logs, disk, graphics or temperature readings and no test action on request. |  |
| Resource allocation | partial | 0% | nothing yet | A fixed limit on tasks at once, a per-worker concurrency flag, task priority and least-busy worker choice. | No allocation by memory or graphics room and no screen to set limits for this computer. |  |
| Management services never public by default | implemented | 100% | source tests | The API listens on loopback only, and the worker link is off by default, refuses all-interface binds and asks before using a network address. | nothing |  |

## 8. Digital twin of the computer

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| CPU as processing facility | partial | 33% | source tests | The Data Center's windows light by load average and its card shows processor load and cores. | No dedicated processor facility, and on Windows the light falls back to memory. |  |
| GPU as rendering and inference laboratory | implemented | 100% | source tests | The GPU room reads the graphics cards at most once a minute; its windows follow memory in use where the driver tells it. | nothing |  |
| RAM as temporary storage | partial | 50% | source tests | Memory in use is a measured figure on the Data Center card only. | No building or visual stands for working memory. |  |
| SSD as archive | missing | 0% | nothing yet | The city's Archive Warehouse follows agent memories and opens Maintenance, not the disk. | No disk reading drives any building. |  |
| Network as transport | missing | 0% | nothing yet | The Network Operations Center shows how many workers are online, but no network traffic is read or drawn. | No traffic reading and no transport that follows it. |  |
| Applications as buildings | partial | 62% | real window | The app's own panels are city buildings you can find and open, and plugins can add building types. | Other programs running on the computer are not represented. |  |
| Background processes as utilities | missing | 0% | nothing yet | The Server Room lists only this app's own processes as text. | No utility structures and no reading of other background processes. |  |
| AI models as laboratories | partial | 0% | nothing yet | The Local Inference Facility shows recorded model calls, tokens and models answering now; Model Testing Rooms open the Model Lab. | No laboratory per installed or loaded model. |  |
| Containers as modular units | missing | 0% | nothing yet | Nothing reads or draws containers. | No container source and no visual. |  |
| Visual activity follows real telemetry | partial | 30% | source tests | City windows follow recorded app state, measured load and memory, graphics memory and recorded model use, read again every 15 seconds. | Disk and network drive nothing yet, and no test compares the lit windows themselves with the reading. |  |
| Safe process management and hardware monitoring through system interfaces | partial | 75% | source tests | Hardware is read through system calls, driver files and one fixed program with no shell, and Stop All ends the app's own runs. | No management of processes on the computer outside the app's own work. |  |

## 9. Personal time machine

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Workspace snapshots | partial | 33% | source tests | A manual world backup copies the databases and sample files. | Project workspace files are not copied, and there is no quick named snapshot. |  |
| Project checkpoints | partial | 36% | source tests | A project can keep its own Git repository, and the user or an approved agent commits to it and sees recent commits. | No way to go back to a checkpoint in the app, and it needs Git installed. |  |
| File version history | partial | 0% | nothing yet | Project files have history only as Git commits and diffs; library documents keep their last five wordings. | No per-file list of versions and no restore of one file. |  |
| Configuration backups | partial | 30% | source tests | World backups carry city, layout and staff settings, and the city layout and workflows can be saved as files. | Comfort, display and cinematic preferences are not backed up, and restore drops most harness settings on purpose. |  |
| Agent memory checkpoints | partial | 25% | source tests | All memories can be exported to a file and imported into a world, and world backups include them. | No checkpoint for one agent and no way to roll memory back, because import skips memories that already exist. |  |
| Automation history | implemented | 100% | source tests | Each workflow run keeps its definition, steps and outcome, is shown in the Automation panel, and can be recovered as a disabled copy. | nothing |  |
| Database backups | implemented | 100% | source tests | Maintenance writes a checksummed, verified copy of the world's databases, and a script restores it into a new profile. | nothing |  |
| Selective restoration | partial | 16% | source tests | Layout and city changes can be undone, one building put back and a past workflow recovered, but a backup restores only as a whole. | You cannot pick a project, memory or workflow out of a backup. |  |
| Backup verification | partial | 38% | source tests | A backup is checked for hashes, database integrity and schema when it is made and again when restored. | No button or command checks an older backup without restoring it. |  |
| Recovery previews | missing | 0% | nothing yet | Nothing shows what a backup holds or would change before restoring it. | No preview of a restore. |  |
| Optional encrypted remote backups | missing | 0% | nothing yet | Backups are unencrypted local folders. | No encryption and no remote destination. |  |
| Explorable archive of snapshots | missing | 0% | nothing yet | The app keeps no list of past backups; the archive building only opens the Maintenance button. | No snapshot catalogue and no way to browse one. |  |
| Never claim operating system rollback | partial | 0% | nothing yet | No screen claims operating system rollback, and the backup page says project files are not in a backup. | No test pins this. |  |

## 10. Security operations center

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Application permission management | partial | 25% | source tests | The window is denied every browser permission, plugins declare permissions, agents have autonomy levels, and some features are opt-in. | No one screen lists or revokes what the app, each agent and each plugin may do. |  |
| Agent capability restrictions | implemented | 100% | source tests | Agents have a fixed tool list and six owner-set autonomy levels that refuse higher actions before any approval is asked. | nothing |  |
| Network activity monitoring | missing | 0% | nothing yet | The window's web requests are blocked, but the app keeps no log or view of connections the main process makes. | A recorded list of outbound connections (model, weather, Discord, worker link) with a screen. |  |
| Dependency vulnerability scanning | partial | 33% | source tests | The release check refuses any shipped npm package and a checklist asks a person to run npm audit. | No automatic scan on main; PR 227 adds scripts/release-audit.js and a CI step. | #227 |
| Secret detection | partial | 0% | nothing yet | Known key shapes are masked in tool output, memories and CRM text. | Generic NAME=value secrets are not masked for agents, and nothing scans a workspace and warns the owner. |  |
| Secure credential storage | partial | 45% | source tests | Provider keys are read from environment variables and never stored; app-made tokens are owner-only files. | App-made tokens are not encrypted with the OS keychain, and POSIX file modes do little on Windows. |  |
| Plugin isolation (merged with section 18 sandboxed execution) | implemented | 100% | source tests | Plugin tools are import-free WebAssembly in a separate Node process under the permission model with time, memory and output limits (not an OS sandbox). | nothing |  |
| Audit logs | partial | 80% | real window | Actions are recorded as typed events, hash-sealed, checkable on the Station Board and listed (latest 12) in Command Mode. | Not shown yet: The owner can search or export the whole record from the window |  |
| Suspicious activity notifications | partial | 33% | source tests | A broken record seal raises a message in the window and chosen events can raise desktop notices. | Refused calls, rejected worker handshakes, changed plugin files and repeated failures raise no security notice. |  |
| Prompt injection defenses | partial | 75% | source tests | Outside text is fenced or labelled as data, writes need approval, plugin instructions cannot change the rules and agents have no internet tool. | Not shown yet: A test with a hostile file shows the injected instruction cannot cause any unapproved action |  |
| Approval gates for sensitive actions | implemented | 100% | real window | Writes, commits, checks, memory saves and plugin calls wait for an approval bound to the exact call, shown in the Approval Office. | nothing |  |
| Sandboxed command execution | partial | 23% | source tests | Agents run only owner-defined checks, with no shell, a scrubbed environment and a stop control. | No OS isolation: an approved check runs project code with the user's file and network access. |  |
| Software bill of materials | partial | 20% | source tests | A tested third-party licence list is generated from the lockfile. | No SPDX or CycloneDX file is produced or shipped with releases. |  |
| Signed updates where supported | blocked | 0% | nothing yet | Packages carry checksums and macOS builds are ad-hoc signed only. | No publisher signature or updater; PR 227 only checks GitHub and verifies a downloaded archive's SHA-256. | #227 |
| Backup integrity verification | partial | 81% | source tests | Export and restore check sizes, SHA-256, database health and the exact schema. | Not shown yet: The owner can verify an existing backup from the window without restoring it |  |
| Least privilege throughout | partial | 61% | real window | The window is sandboxed behind one allowlisted call, plugin permissions must be exact and checks get a scrubbed environment. | Window hardening flags are not pinned by a test, and approved checks run with full user rights. |  |
| Agents cannot silently read sensitive files, send private data or destroy | partial | 72% | source tests | File tools stay inside the workspace, writes need approval and there is no internet or delete tool. | Reading .env or a key file in the workspace needs no approval, and only known key shapes are masked before it reaches the model. |  |

## 11. Dream internet

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Browser integration | missing | 0% | nothing yet | Nothing: the window blocks all web requests, pop-ups and navigation. | Any way to open, read or save a web page from the app. |  |
| Research agents | partial | 25% | source tests | A Researcher class and a reviewed research workflow let an agent read, search and compare files already in the project. | No web search or page reading, because agents have no internet tool on purpose. |  |
| Website collections | missing | 0% | nothing yet | Nothing: there is no list of saved web addresses. | Saving, naming, grouping, searching and exporting links. |  |
| RSS feeds | missing | 0% | nothing yet | Nothing: no feed reader or parser. | Subscribing, fetching and reading RSS or Atom feeds. |  |
| Read-later | missing | 0% | nothing yet | Nothing: no read-later list. | A queue of saved pages or texts with read state. |  |
| Semantic browsing history | missing | 0% | nothing yet | Nothing: there is no browsing, and memory search is keyword only. | A history of pages read and search by meaning. |  |
| Offline article archives | partial | 25% | source tests | The Knowledge Library keeps pasted text documents offline with a hash, kept earlier wordings and keyword search. | No saving of a web article, no source address or capture date, no pictures. |  |
| Source verification | partial | 30% | source tests | Each memory version has a citation with a hash and origin status, and says when no source was verified. | No check of a claim or a saved copy against its original source. |  |
| Research timelines | missing | 0% | nothing yet | Nothing: events are stored per task, but no research timeline view exists. | A dated view of a research topic's sources, notes and reports. |  |
| Download management | missing | 0% | nothing yet | Nothing: the app downloads no files. | A download queue with progress, cancel, checksum and a list of finished files. |  |
| Website monitoring | missing | 0% | nothing yet | Nothing: schedules exist for workflows, but none checks a web page. | Scheduled checks of chosen pages that record changes and failures. |  |
| User-approved browser automation | missing | 0% | nothing yet | Nothing: agents have no browser tool. | Agent steps on a web page, each approved by the owner and recorded. |  |
| Websites and collections shown as stores, libraries, offices, hidden districts | missing | 0% | nothing yet | Nothing: no city or map place stands for a website or collection. | Places that are built from the owner's collections and open them. |  |
| Respect for access restrictions and licences | missing | 0% | nothing yet | Nothing applies to web content, because the app reads none; only plugins declare a licence. | Rules for robots.txt, sign-in walls, rate limits and a licence note on saved content. |  |

## 12. Creative production district

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Blender integration | partial | 30% | real window | A .glb model, such as a Blender export, can be imported into the city, and developer scripts build the city kit in Blender. | No in-app link to the user's Blender projects, no .blend handling, no export or render action. |  |
| Godot integration | partial | 0% | nothing yet | Agents can edit a Godot project's text files with approval and run a user-defined godot command as a check; nothing is Godot-specific. | No Godot project detection, ready-made checks, run or export action. |  |
| Roblox Studio workflows | missing | 0% | nothing yet | Nothing: no Roblox code or template. | Project template, file sync and checks for Roblox work. |  |
| FFmpeg | missing | 0% | nothing yet | Nothing built in; a user could define ffmpeg as a project check, and PR 273 only detects the program and does not run it. | Media conversion, trim or export jobs with progress and recorded outputs. |  |
| Krita | missing | 0% | nothing yet | Nothing: no Krita code. | Open a project file in Krita, batch export and register the result. |  |
| GIMP | missing | 0% | nothing yet | Nothing: no GIMP code. | Open a project file in GIMP, batch export and register the result. |  |
| Audacity | missing | 0% | nothing yet | Nothing: no Audacity code. | Open audio in Audacity and take the exported file back into the project. |  |
| OBS Studio | missing | 0% | nothing yet | Nothing: no OBS code. | Connection to OBS for scenes and recording control. |  |
| ComfyUI | missing | 0% | nothing yet | Nothing: no ComfyUI code. | Sending an approved prompt graph to a local ComfyUI and saving its images. |  |
| Image and video generation providers | missing | 0% | nothing yet | Nothing: the app has no program or service that makes a picture or video. | Provider adapters, cost limits and saving of generated files. |  |
| Asset management | partial | 18% | source tests | On main only city 3D models can be imported, listed, placed and deleted; PR 273 adds hashed file versions and approval for images, video and sound. | A project asset library with preview, tags, search and licence notes. | #273 |
| Project templates | partial | 44% | source tests | Workflow templates and three studio checklist templates exist. | Templates that create a creative project's folders, files and checks. |  |
| Render queues | missing | 0% | nothing yet | Nothing: workflow runs and checks exist, but there is no render queue. | A queue of render or export jobs with order, progress, cancel and retry. |  |
| Storyboarding | missing | 0% | nothing yet | Nothing on main; PR 273 keeps a storyboard as approved plain text written by the owner or an agent. | Panels with pictures, shot order and durations. | #273 |
| Animation timelines | missing | 0% | nothing yet | Nothing: no timeline editor. | Tracks, keyframes, playback and export. |  |
| Audio libraries | partial | 22% | source tests | Dream Radio plays files picked each session, queued under ten genres. | A kept library with metadata, search, licence notes and use in projects. |  |
| Reference collections | partial | 30% | source tests | The Knowledge Library keeps text documents of type reference or brand on shelves. | Image, audio or link references, boards and licence fields. |  |
| Collaborative AI creative agents | partial | 23% | source tests | Creative Designer and Video Producer classes write plans, and agents can hand sub-tasks to each other. | A creative pipeline with shared productions, reviews between agents and real media output. |  |

## 13. Procedural world engine

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Infinite malls | partial | 20% | source tests | A retail district builds mall exteriors, and about one corridor stretch in three in the Forgotten District opens a seeded single-atrium mall level. | No mall you can keep walking through; each level is one 22 by 26 m room, and generated mall buildings are empty units inside. |  |
| Underground railway stations | implemented | 100% | source tests | Every district has a subway station with stairs, platforms and watched train rides. | nothing |  |
| Vintage hotels | partial | 20% | source tests | A hotel building style with crown and sign is generated in the Forgotten District. | No hotel inside: no lobby, guest corridor or rooms; a hotel that opens no app is an empty unit. |  |
| Empty ballrooms | partial | 37% | source tests | One building is named Hotel Ballroom; inside it is the generic 'Empty unit' room with only exit, lift and stairs (checked with a node probe). | No ballroom interior. |  |
| Corporate offices | partial | 62% | source tests | Office districts and named office buildings with desks, terminals and seats where real agents are drawn; generated filler towers are empty inside. | Not shown yet: Each agent has a seat in a workplace |  |
| Research laboratories | implemented | 100% | source tests | A research campus district with laboratory rooms that open the research, scout and model panels. | nothing |  |
| Data centers | partial | 57% | source tests | A data center with a server hall room, windows lit by measured load, opening the Server Room. | Not shown yet: The data center has a server hall interior |  |
| Brutalist cities | partial | 42% | source tests | A brutalist style is used across the civic, office, stacks and studio zones, without end past the twelve districts. | Not shown yet: Brutalist buildings are generated in endless outer districts from the seed |  |
| Residential districts | partial | 0% | nothing yet | Residential and Agent districts with houses and apartments, a home office and agent homes; generated houses are empty inside. | Not shown yet: Residential districts exist with houses and apartments; Agents can have a home there |  |
| Industrial facilities | partial | 0% | nothing yet | An industry zone builds data centre and warehouse exteriors, and named facilities have server halls or vault rooms. | No plant or factory interior, and generated industrial buildings are empty units. |  |
| Hidden maintenance tunnels | implemented | 100% | source tests | Service levels under blocks are joined by tunnels, and unmarked passages link some buildings. | nothing |  |
| Poolrooms | partial | 20% | source tests | The colony local view has seeded 'Swimming Pool' wings that are a colour theme on the same tile grid, and Godot has a POOLNET focus room. | No walkable poolroom with water and tile in the city or the desktop 3D view. |  |
| Libraries and archives | implemented | 100% | source tests | A Memory District with reading rooms and vaults that open memory, library and backup panels. | nothing |  |
| Non-Euclidean interiors | partial | 42% | source tests | A corridor that goes on for up to 100000 stretches and doors that move you to distant or impossible places. | No impossible geometry inside one space, such as loops, rooms bigger than outside seen continuously, or layouts that change behind you. |  |
| Persistent layouts | implemented | 100% | source tests | Owner edits are saved per world, with undo, export and import. | nothing |  |
| Deterministic seeds | implemented | 100% | source tests | The city and the colony wings grow from a seed the owner can change. | nothing |  |
| World streaming | implemented | 100% | source tests | Blocks are generated around the camera and dropped behind it, on the main thread. | nothing |  |
| Modular assets | implemented | 100% | source tests | A named low-poly kit is used by streets and rooms and exported as GLB files. | nothing |  |
| Dynamic lighting | implemented | 100% | source tests | Light follows the hour and weather, and the Cinematic look adds sun shadows and lamp light. | nothing |  |
| User-created districts (merged: same bullet in sections 13 and 15) | partial | 44% | source tests | The owner can name and zone already generated districts past the first twelve and place buildings in them. | No way to create a district with its own bounds or purpose, the first twelve cannot be redrawn, and the window offers no colour picker for a district. |  |
| Functional districts map to a real thing | implemented | 100% | source tests | Every named building opens a real panel or action, or says it is scenery. | nothing |  |
| Recreational places clearly told apart from operational ones | partial | 36% | source tests | Fiction is labelled, scenery says nothing runs there, and the Entertainment District text says it is apart from work. | Arcade, commons and venues carry no 'recreation' mark on their card, label or the map. |  |

## 14. Environmental intelligence

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Local time | implemented | 100% | source tests | The map and city follow the device clock, or a fixed choice. | nothing |  |
| Weather | implemented | 100% | source tests | Opt-in live Open-Meteo weather, plus labelled generated weather in the city. | nothing |  |
| Sunrise and sunset | partial | 44% | source tests | With live weather on, the map uses the location's real sunrise and sunset. | Without live weather the hours are fixed, and the 3D city always rises at 6 and sets at 18. |  |
| Seasons | implemented | 100% | source tests | The city changes leaves, lawns and weather odds by calendar season or choice; the colony map ignores season. | nothing |  |
| Day and night | implemented | 100% | source tests | Map and city have day, dawn, dusk and night. | nothing |  |
| Ambient lighting | implemented | 100% | source tests | Flat map, 3D map and city light themselves from the hour, weather and the owner's choice. | nothing |  |
| Real system workload | implemented | 100% | source tests | City data and GPU buildings light and report from measured load and memory. | nothing |  |
| User activity | partial | 57% | source tests | In-app idle time starts the screensaver, and a Station Board activity map counts recorded events. | Nothing else in the environment responds to how the user is working. |  |
| Agent activity | implemented | 100% | source tests | Agents, lit windows and scenes follow recorded agent states. | nothing |  |
| Scheduled events | partial | 0% | nothing yet | Schedules run, the panel shows the next run, and a lamp says a Night Shift is queued. | The city and map show nothing for upcoming or just-fired schedules. |  |
| Cached weather with offline fallback | implemented | 100% | source tests | The last reading is kept in memory for up to 30 minutes, then the app falls back to the device clock and the city to generated weather. | nothing |  |
| Cinematic idle screensaver | partial | 55% | source tests | Palm Court, a moving mall walkthrough, starts after a chosen idle time. | Not shown yet: It never covers approvals or a busy desk | #261 |
| OLED protection (moving composition, brightness, fewer static elements, low-power drawing) | partial | 0% | nothing yet | The screensaver moves and caps its resolution and frame rate; with low effects or reduced motion it is a still picture. | On main there is no dimming, black screen or hiding of fixed panels; PR 261 adds these and is not merged. | #261 |

## 15. Customization engine

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Custom themes | implemented | 100% | real window | An owner can install a plugin folder with colour themes, checked for contrast; the city has five built-in themes. | nothing |  |
| Alternative desktop layouts | partial | 40% | source tests | A Station Desktop launcher with pins and a Classic desktop with draggable windows. | Window positions are not saved and no layouts can be named or switched. |  |
| Custom world architectures | partial | 70% | source tests | Seeds, zoning, layouts, building templates, plugin building types, imported models and furnished rooms. | No user-defined building style, district pattern, room kind or road layout. |  |
| Texture packs | missing | 0% | nothing yet | Surfaces are made by shaders or flat colours; nothing loads textures. | Texture pack format, checks, import and use. |  |
| Lighting presets | implemented | 100% | real window | Built-in presets: local, night, dusk and day for the map, and fixed hours for the city. | nothing |  |
| Sound packs | missing | 0% | nothing yet | Cues and city ambience are fixed synthesised tones and noise. | No way to load or choose other sounds. |  |
| Custom radio stations | partial | 25% | source tests | Ten fixed genres that play local files picked each session. | The owner cannot create or name a station, and playlists clear on quit. |  |
| Custom characters | implemented | 100% | source tests | Agent looks are built from fixed parts, with extra clothing choices in the city. | nothing |  |
| Widget layouts | missing | 0% | nothing yet | Only app pins; there are no widgets to arrange. | Widgets, placement and saving. |  |
| Keyboard shortcuts | partial | 30% | source tests | City keys can be remapped; all other shortcuts are a fixed list. | App-wide, map and local view shortcuts cannot be changed. |  |
| Accessibility profiles | partial | 33% | real window | Separate motion, effects, light, size and sound settings. | No named profiles that set several at once, and no high-contrast choice. |  |
| Custom shaders | missing | 0% | nothing yet | Shaders are built in only. | No user shader loading or safety checks. |  |
| Importable community presets | partial | 50% | source tests | City layouts, building templates, plugin folders and text data packs can be imported from files. | Look and comfort presets (graphics, lighting, controls) cannot be exported or imported. |  |
| Graphical presets from PSX to modern | implemented | 100% | real window | The city offers PS1, PS2, Modern, Cinematic, lightweight and 2D. | nothing |  |
| Presentation settings kept apart from function | implemented | 100% | source tests | Look and comfort choices are separate checked files beside the worlds. | nothing |  |

## 16. Accessibility

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Reduced-motion mode | partial | 55% | real window | A System, Less or Full motion choice, also following the operating system setting; Godot 2D has its own. | Not shown yet: Arrival and other cinematics go still under reduced motion |  |
| Sensory-friendly lighting | partial | 50% | real window | Night, Dusk, Day or local light, and Balanced or Low effects that stop flicker and moving light. | Not shown yet: Low effects removes every looping animation | #261 |
| Adjustable interface complexity | partial | 10% | source tests | Overview and Console can be folded and the desktop can show pinned apps only. | A saved simple level that hides advanced and fiction features. |  |
| Distraction-free mode | missing | 0% | nothing yet | There is no mode; panels can only be folded one at a time. | One switch that shows just the current task and holds back scenery, sounds and notices. |  |
| Focus timers | partial | 44% | real window | Godot 2D has a timed focus session; the Electron Focus Cave records a goal from start to end with no timer. | A countdown with chosen length and an end signal in the desktop app. |  |
| Task breakdown assistance | partial | 33% | source tests | The Planning Room splits an objective into steps, and an agent can propose them for the owner to accept. | Steps the person does themselves and ticks off; every step belongs to an agent. |  |
| Adjustable notification intensity | partial | 55% | source tests | Three desktop notice kinds are each off by default, and sound cues can be switched per kind with a volume. | Not shown yet: Sound cues are off until chosen and each kind can be silenced |  |
| Screen reader support | partial | 27% | source tests | Controls have names, live regions announce changes, and lists use proper roles; no real screen reader has been tried. | A recorded pass with a real screen reader. |  |
| Keyboard navigation | partial | 55% | source tests | F6 moves between regions, arrows and letters drive the map, Escape closes, and ? lists the keys. | Not shown yet: The finder is fully usable by keyboard in the real window |  |
| Color vision accessibility | partial | 20% | source tests | States are mostly written in words and plugin themes must meet 4.5:1 contrast. | A color-vision or high-contrast choice and a check that no state relies on color alone. |  |
| Text scaling | implemented | 100% | real window | The whole window scales to 100, 125 or 150 percent; Godot 2D has a reading size. | nothing |  |
| Simplified navigation | partial | 62% | source tests | The Station Finder and the grouped station desktop list every panel by name. | A test that opens the launcher by keyboard in the real window. |  |
| Optional visual progress indicators | partial | 20% | source tests | Plans show 'x of y steps done' in words and the sample job has a checklist. | Visual progress bars for tasks, plans and runs, and a switch to show or hide them. |  |
| Configurable audio intensity | implemented | 100% | source tests | Cue volume, a separate radio volume and a city ambience switch; sound is off by default. | nothing |  |
| Essential functions never require exploration, games or animations | implemented | 100% | source tests | Every panel opens from a button, cinematics can be skipped, and no tool is locked behind a game. | nothing |  |

## 17. Personal cloud

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Workspace sync | missing | 0% | nothing yet | Worlds can be backed up and restored by hand, without workspace files. | No sync of projects or workspace files between devices. |  |
| Encrypted file sync | missing | 0% | nothing yet | No file sync of any kind. | No encryption, transport or sync engine for files. |  |
| Agent memory sync | partial | 30% | source tests | Memories can be exported and imported by hand between worlds, and an existing one is skipped. | No sync, and later edits or deletions never reach the other side. |  |
| Configuration sync | missing | 0% | nothing yet | Comfort, display and city choices stay in each computer's profile. | No export or sync of settings. |  |
| Remote task monitoring | partial | 33% | source tests | A token-guarded API and a counts-only observer listener show tasks, on this computer only. | No way to watch from a second device and no screen for it. |  |
| Secure device pairing | partial | 50% | source tests | Worker computers pair with a one-time expiring code and their own encryption keys. | No pairing of a personal device for sync or monitoring. |  |
| Conflict resolution | missing | 0% | nothing yet | No two-sided merge exists. | No detection or resolution of conflicting edits. |  |
| Offline-first | partial | 0% | nothing yet | The app keeps its data locally and its window test makes no outbound request. | No sync queue that catches up after being offline. |  |
| Selective sync | missing | 0% | nothing yet | Nothing; only single receipt summaries or a memory archive can be carried by choice. | No choice of what syncs. |  |
| Device revocation | partial | 50% | source tests | A worker computer can be revoked, which cuts its connection and ends its key. | No revocation for sync or monitor devices, which do not exist. |  |
| Evaluation of Syncthing, WebDAV and self-hosted storage | missing | 0% | nothing yet | These names appear only in roadmap and idea lists. | No written comparison or prototype. |  |
| Cloud optional | partial | 44% | source tests | The app runs with local models or a labelled demo and needs no account or cloud service. | Not shown yet: The window flows run with no outbound request |  |

## 18. Plugin marketplace and SDK

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Documented SDK and developer documentation (merged) | partial | 45% | source tests | The SDK document covers manifest, permissions, ABI, lifecycle and author commands. | Not shown yet: The document describes every manifest field, permission and ABI export; A test fails when the document and the validator disagree |  |
| Versioned APIs | partial | 62% | source tests | The manifest schema, SDK, tool ABI, city contract and local API carry versions. | Not shown yet: A written rule says when each version number changes and how long old ones work |  |
| Manifests | implemented | 100% | source tests | A strict manifest with unknown keys refused is required. | nothing |  |
| Permission declarations | implemented | 100% | source tests | Plugins declare exactly the permissions they use and the owner reviews them before install. | nothing |  |
| Compatibility validation | implemented | 100% | source tests | App version range, SDK version and WebAssembly exports are checked at install, enable and rollback. | nothing |  |
| Dependency management | partial | 0% | nothing yet | Only Godot world packages declare and enforce dependencies; desktop plugins have none. | Plugin manifests cannot name other plugins or versions. |  |
| Plugin signing | missing | 0% | nothing yet | A SHA-256 fingerprint pins the reviewed bytes but proves no author. | No publisher signature, trusted keys or revocation. |  |
| Installation and removal | implemented | 100% | real window | Plugins install from the catalog or a folder after review and can be turned off or removed. | nothing |  |
| Plugin update rollback | implemented | 100% | source tests | The last five plugin versions are kept and can be rolled back from the Plugin Store. | nothing |  |
| Example plugins | implemented | 100% | source tests | One tool plugin with source and one data-only pack ship in the catalog. | nothing |  |
| Community district packages | partial | 23% | source tests | Godot has shareable room packages; the desktop has plugin building types and city layout import and export. | No district package that bundles buildings, placement and metadata for the desktop city. |  |

## 19. Self-healing and reliability

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Crash recovery | partial | 69% | source tests | After a kill the harness reopens, repeats no write and marks interrupted work; a start that fails says why and what to do. | A crashed or hung window or graphics process is not handled. |  |
| Service health checks | partial | 27% | source tests | Model providers can be health checked and silent workers are dropped. | No health view for the app's own services (runner, worker link, databases, scheduler). |  |
| Automatic restart policies | partial | 72% | source tests | Workflow steps and workers retry with back-off, and the colony’s own link tries again until it opens or is turned off. | Give-ups are not recorded, and no general restart policy exists. |  |
| Database integrity checks | partial | 41% | source tests | harness.db is quick-checked when a world opens and databases are checked in backups. | mall.db and the other world stores get no check when opened. |  |
| Configuration validation | partial | 80% | source tests | Saved settings, world catalogue, model routes and manifests are validated when read or set. | Not shown yet: The owner is told which setting was reset |  |
| Resource leak detection | missing | 0% | nothing yet | The Server Room measures memory when asked, but nothing tracks growth. | No sampling, threshold or warning for growing memory, handles or child processes. |  |
| Safe mode | missing | 0% | nothing yet | GPU drawing and effects can be reduced, but there is no safe mode. | No start option that disables plugins, schedules, agents and the worker link. |  |
| Diagnostic reports | missing | 0% | nothing yet | Server Room shows measured numbers only; no report can be saved. | An exportable report of versions, health, errors and integrity results without secrets or private content. |  |
| Update rollback (the app) | missing | 0% | nothing yet | An older archive can be run by hand, but it refuses a database a newer version migrated. | No pre-update copy of the data and no way back after a migration. |  |
| Corrupted cache recovery | partial | 63% | source tests | Broken preference files fall back to defaults and a damaged city can be reset with the bad copy kept. | A damaged world catalogue or seal file has no in-app repair. |  |
| Dependency checks | partial | 33% | source tests | Git and agent tools are looked up on PATH and a missing Ollama is stated where used. | No single check of what each feature needs and whether it is present. |  |
| Graceful degradation | partial | 23% | source tests | The app works offline, falls back between owner-listed models, keeps a damaged database untouched, and its recovery advice reaches the window. | A damaged world catalogue gives a message and no window; no test drives the window with a damaged database. |  |
| User-approved repairs | partial | 25% | source tests | A damaged city can be reset by the owner and a backup can be restored by script. | The app proposes no other repair and has no restore button. |  |
| Maintenance department with real health and recovery | partial | 14% | source tests | The Maintenance panel only exports a verified backup. | No health results, recovery history or repair actions there. |  |

## 20. Performance and hardware

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Windows support | implemented | 100% | source tests | Hosted Windows tests, window acceptance and packaging run in CI. | nothing | #227 |
| macOS Intel support | implemented | 100% | source tests | CI tests and packages on an Intel Mac runner. | nothing |  |
| macOS Apple Silicon support | implemented | 100% | source tests | CI tests and packages on an arm64 Mac runner. | nothing |  |
| Linux support | implemented | 100% | source tests | CI tests, accepts and packages on x64 and arm64 Linux. | nothing |  |
| Raspberry Pi support | partial | 54% | real window | An arm64 build tested on a hosted arm64 runner, a Pi launcher with low power, and the owner's report of 60 frames a second. | No scripted or recorded measurement on real Pi hardware; display driver and memory use are unchecked. |  |
| Performance profiles (ultra-low-power, Pi, integrated, balanced, gaming, workstation, cinematic) | partial | 50% | source tests | City graphics presets, effects full, balanced or low, and a low power launch mode. | No single named profile for the whole app; integrated graphics, gaming PC and workstation do not exist. |  |
| Headless server profile | implemented | 100% | source tests | The harness CLI runs and serves a world with no window, on a token-guarded local API. | nothing |  |
| Asset streaming | partial | 33% | source tests | Generated block meshes are built and uploaded as you move, and imported models are fetched when first needed. | No background or distance-based loading and unloading of assets; building runs on the main thread. |  |
| Adaptive resolution | partial | 37% | source tests | The Cinematic city and 3D map lower and raise picture size with frame time; other city presets use fixed sizes. | Not shown yet: Picture size falls on a slow machine and recovers without swinging |  |
| Level of detail | implemented | 100% | source tests | Near blocks are built in full and far blocks simpler. | nothing |  |
| Object pooling | partial | 0% | nothing yet | City name labels are reused and blocks are cached. | Moving people, traffic and rain copy into new typed arrays every frame. |  |
| Occlusion culling | missing | 0% | nothing yet | Only out-of-view (frustum) culling; blocks hidden behind buildings are still drawn. | Occlusion test. |  |
| Lazy loading | implemented | 100% | source tests | World blocks, detail meshes and the fine renderer are made only when needed; UI modules all load at start. | nothing |  |
| Background task scheduling | implemented | 100% | source tests | A priority queue runs a few tasks at once, schedules fire workflows, and low power defers covered reads. | nothing |  |
| Configurable resource limits | partial | 61% | source tests | Token limits per agent, department and organization, plus per-task step and token budgets. | The number of tasks run at once (default 2) is not a user setting, and there is no memory, processor or frame-rate cap. |  |
| Real benchmarks | partial | 0% | nothing yet | Harness and city benchmark scripts that name the machine, with container results. | No recorded numbers on a graphics card, Windows, macOS or a Pi, and the harness table is from version 0.41.0. |  |

## 21. Experimental integrations

| Feature | State | Done | Proved in | What works | What remains | Pull requests |
| --- | --- | ---: | --- | --- | --- | --- |
| Model Context Protocol (optional) | partial | 25% | source tests | A read-only stdio MCP server for receipts and a client for that bundled server only. | No MCP server over the harness with revocable grants and no client for other servers. |  |
| Agent-to-agent interoperability (optional) | missing | 0% | nothing yet | Agents only delegate to each other inside this app; no outside agent can connect. | A written evaluation and a protocol adapter such as A2A cards over loopback. |  |
| Local speech recognition (optional) | missing | 0% | nothing yet | None; the window refuses every permission, including the microphone. | A local engine, consent for the microphone and a push-to-talk control. |  |
| Local text-to-speech (optional) | missing | 0% | nothing yet | No speech output; Godot screen-reader labels are not text-to-speech. | A local voice, a read-aloud control and settings. |  |
| Spatial audio (optional) | partial | 37% | source tests | City ambience changes its levels by place but nothing is positioned in space. | Sources placed in the city with panning and distance from the listener. |  |
| Optional VR and AR (optional) | missing | 0% | nothing yet | No WebXR or OpenXR code in the app or Godot editions. | An evaluation and an opt-in headset mode. |  |
| Hardware sensors (optional) | partial | 0% | nothing yet | Memory, load, GPU use where the driver reports it, and a Raspberry Pi temperature at launch. | No temperature, fan, battery, power or network sensors in the app. |  |
| Smart home controls (optional) | missing | 0% | nothing yet | None. | A Home Assistant adapter with read-only state and approved actions. |  |
| Personal digital assistants (optional) | partial | 27% | source tests | The owner can chat with a crew member or give agents tasks and schedules. | No single assistant with reminders, calendar or a daily briefing. |  |
| Virtual machine management (optional) | missing | 0% | nothing yet | None. | An evaluation and a list, start and stop adapter for a local hypervisor. |  |
| Sandboxed application environments (optional) | partial | 27% | source tests | Plugin WebAssembly runs in a restricted process; project checks run as the user with no sandbox. | Operating system isolation for programs and checks. |  |
| Local multiplayer workspaces (optional) | missing | 0% | nothing yet | One person per world; worker machines only run models. | Authenticated local sessions, roles, sync and revoke. |  |
| Collaborative world editing (optional) | missing | 0% | nothing yet | World edits are single user; sharing carries receipt summaries only. | Two people editing one world with conflict handling. |  |
| Distributed rendering (optional) | missing | 0% | nothing yet | Nothing renders on another machine; workers run model calls only. | An evaluation and a render job type for workers. |  |
| Offline personal search engines (optional) | partial | 27% | source tests | Keyword search over memory and library text, and a finder for panels. | No single search over tasks, events, reports and the owner's files. |  |
| Personal digital libraries (optional) | partial | 57% | source tests | A Knowledge Library of text documents on shelves with types, wordings and search. | Text only: no PDF, ebook or media collections. |  |
| Project management integrations (optional) | missing | 0% | nothing yet | There is an internal task board and Planning Room, but no link to any outside tool. | Import or sync with tools such as GitHub Issues, Jira or Linear. |  |
| Developer environments (optional) | partial | 40% | real window | The Engineering Lab gives each project a repository, named checks, diffs, commits and patch export. | No editor, terminal, debugger or reproducible toolchain setup. |  |
| Git visualization (optional) | partial | 0% | nothing yet | The lab lists recent commits, changed files and a text diff. | No branch graph, per-commit diff or history of a file. |  |
| AI-assisted debugging (optional) | partial | 36% | source tests | An agent can read files and diffs, ask to run a check, read its output and propose approved writes. | No one-press flow from a failed check to an agent, and no debugger or stack-trace view. |  |
| Privacy-preserving analytics (optional) | partial | 40% | source tests | Token use and recorded activity are counted on this computer and sent nowhere. | No trends over time, export or written privacy statement for analytics. |  |
