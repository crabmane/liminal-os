# Dreamworld 2D milestone evidence

The 2D branch is independent of the existing 3D application. “Verified” below describes the actual local acceptance work, not completion of the entire vision.

| Milestone | Verified in this branch | Still open |
| --- | --- | --- |
| M1 · Open for business | Walkable pixel mall, real synthetic check, durable receipts, tested renderer controls. The real portable Electron window opened and reopened on hosted Windows. `npm run accept:ui` drives the real window in Windows CI: keyboard and floor-tile walking, the check, Export patch with a stubbed Save As (write, refuse an existing name, cancel), receipt reopen after relaunch, step-to-frame time and memory bounds. | The real OS Save As dialog and how walking feels by hand still need a person on Windows. |
| M2 · Closing/Night Shift | Approval-gated offline and optional local-model paths; exact Git verification in a disposable worktree; bounded one-shot scheduling. A report command checks both fixture repairs, abstention and unchanged originals without retaining samples. | Live Ollama with an approved installed model, native sleep/reopen and OS-level inference egress. No recurring schedule. |
| M3 · Staff Tower | Durable project profiles, sessions and handoffs; opt-in, bounded aggregate imports for Claude Code stream-json and Codex JSONL; preview and exact attachment to one session. No prompts, raw results, paths or captured IDs stored. | Live CLI session attachment, separate terminals, multi-window approvals, provider review and native file pickers. |
| M4 · Expand the mall | The atrium and the generated wings are one floor on one map: walk out through the Passage Gate or three other doorways, wings stream in ahead of the walker and out behind it, and the view follows outside the atrium. Four aligned gates and one persistent editable nook per wing, scoped to the world and seed. `npm run accept:ui` walks 44 tiles of wings in the real window and checks streaming, median frame time and page size. | Bulk editing. Frame and memory numbers come from Xvfb and hosted runners so far; a real Windows GPU and how the walk feels by hand still need a person. |
| M5 · Automate and connect | Visual workflow cards edit steps and dependencies without JSON; immutable versions, scoped review, drafts and replay. Includes local notes and a bundled read-only MCP subprocess. | External MCP tools, IDE/browser companions, live connectors and arbitrary new step types. |
| M6 · Ship the core | Pinned unsigned Windows x64 portable build with checksums and a verified hosted cold launch and reopen; selected-world v2 backups and a legacy-compatible, paused restore preserve workflow, sample, Staff, housing, Exchange, Academy and Studio state. | Hands-on Windows workflow check, in-place upgrade and uninstall; signing/installer and native Save As. Cross-world offers and ephemeral grants are intentionally excluded. |
| M7 · Exchange/Academy/Studios | Data-only pack verification/rollback, receipt-backed evaluations and release cards. Optional studio enrollment requires three real checker holdouts for the exact evaluation before promotion. | Public registry, executable extension isolation and production pipeline. Holdout fixtures are public synthetic checks, not a blind model benchmark or training. |
| M8 · Network/Multiverse | Isolated worlds, explicit summary transfer, authenticated local loopback. Optional AES-GCM files transfer bounded receipt totals between independent installations with preview, approval and deduplication. | Physical second-device validation, live encrypted network transport, identity verification, cross-world file/agent sharing and distributed execution. |
| M9 · Ecosystem release | Integrated offline run verifies workflow, real receipt, Academy gate, release card, encrypted transfer, backup, paused restore, disposable worktree and restart. | Native Windows and live provider/cross-device release acceptance. No signed or public binary release. |

## Hosted Windows evidence

[GitHub Actions run 49004639233](https://github.com/crabmane/liminal-os/actions/runs/49004639233) tested revision `24fb7ad` on Windows x64: 85 tests passed, the offline rehearsal passed, the package verified all 112 files, and the native Electron window opened and reopened on the same disposable profile. The automated launch did not exercise the native save dialog, interact with the map, or manually reopen a receipt.

## Test and reproduce

- `npm test`: core, Git, renderer DOM, real SQLite, loopback transport, packaging fixtures, MCP subprocess and offline ecosystem integration.
- `npm run rehearse`: real link-check receipt without graphics.
- `npm run accept:ui`: M1 and M4 acceptance through the real Electron window (Linux: `xvfb-run -a npm run accept:ui`): walking, the check, export, receipt reopen, then a walk through the open world. Save As is answered by a stub, so the OS dialog itself is not exercised.
- `node scripts/smoke-local-model.js MODEL:TAG --ollama-cloud-disabled`: opt-in live Ollama acceptance with an already-installed local model, returning a minimized result and deleting the disposable fixtures. The cloud development host had no local model and did not run this test.
- `npm run package:win` on Windows after `npm ci`: assemble a versioned portable build. See [M6 packaging and native smoke](M6-packaging.md).
- `node scripts/restore-backup.js BACKUP_FOLDER NEW_PROFILE_FOLDER`: restore only into a new path. Restored dispatch is paused and queued shifts are cancelled so they cannot accidentally replay.
- `node scripts/mcp-receipts.js APPROVED_PROFILE_DIRECTORY`: optional stdio server for an already-running MCP client. It implements only `receipt_list` and `receipt_evidence`. It does not expose notes, paths, patches, mutation, or execution. Wire it to a trusted client only. The server is not started through the desktop app. Transport and tools follow the [2025-11-25 stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
- Module notes: [Staff](M3.md), [Open world and wings](M4-passage.md), [Visual workflow](WORKFLOW_GRAPH.md), [Ecosystem](M7.md), [Multiverse and local network](M8.md).

## Stop and recovery

**Stop All** pauses all worlds and asks managed local inference to cancel. It revokes ephemeral private-worker grants. The receipt remains a review artifact, never a merge or publication. Archiving stops a world without deleting it. The external Ollama daemon is independently managed, so app cancellation does not guarantee immediate daemon termination. A restore never grants a publisher identity or starts a recovered job. Data-only pack hashes detect content changes against an expected digest; they are not signatures or a publisher endorsement.
