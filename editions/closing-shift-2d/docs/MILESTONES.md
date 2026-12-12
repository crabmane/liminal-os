# Dreamworld 2D milestone evidence

The 2D branch is independent of the existing 3D application. “Verified” below describes the actual local acceptance work, not completion of the entire vision.

| Milestone | Verified in this branch | Still open |
| --- | --- | --- |
| M1 · Open for business | Walkable pixel mall, disposable project, real link check, persisted receipts; renderer control integration tested against the real kernel via a DOM bridge. | Native Electron launch, Windows input, renderer performance and native save dialog smoke. |
| M2 · Closing/Night Shift | Approval-gated offline and local-model paths, exact Git worktree verification on a scratch repo, untouched original, scoped ambiguous choice, one-shot scheduling, cutoff and duplicate avoidance. | Live Ollama on both varied fixtures, native sleep/reopen and confirmed OS-level inference egress control. No recurring schedule. |
| M3 · Staff Tower | Durable project profiles, separate evidence-linked sessions, handoff history, CLI discovery, separately approved fixed version diagnostics, and bounded Codex transcript summaries. | Actual Claude Code and Codex session attachment, separate live terminals, multi-window approval and cross-agent model review. |
| M4 · Expand the mall | Connected Greenhouse, Archive, Transit and Residences; scoped persistent furniture, seeded room variations, layout import/export/undo, and explorable seeded chunks with four aligned gates and a fixed 49-tile viewport. | Integrating generated wings with the main atrium geometry, persistent editing of generated chunks, production editor and native framerate/memory measurements. |
| M5 · Automate and connect | Scope preview, versioned checker recipes and dependency graphs, durable owner review and Markdown output, read-only replay, scoped notes search, and a bundled read-only MCP stdio server and client. | General visual editor for additional step types, external MCP tools, IDE/browser companions and live third-party connectors. Release-claim checking is heuristic, not comprehensive. |
| M6 · Ship the core | Pinned Electron portable Windows x64 directory assembled using real Windows binaries; archive/checksum validation; selected-world workflow/sample backup and restore to a new paused profile. | Actual Windows cold launch, in-place upgrade and uninstall smoke; signing, installer and native save dialog. Staff, layouts and ecosystem side stores are excluded from the workflow backup. |
| M7 · Exchange/Academy/Studios | Data-only packs with SHA-256 and exact permission approval, version rollback, real receipt-backed evaluations, studio project links, and export of a self-contained release card from passing evidence; no training or executable packs. | Public registry, isolated executable extension runtime, enrollment, production pipeline and independent holdouts. |
| M8 · Network/Multiverse | Actual isolated world profiles, pause, archive/restore, legacy reuse, authenticated bounded fixture checks on real same-device loopback, no retry on unknown outcomes, and separately approved minimal receipt-summary imports across profiles. | Two-device evidence, encrypted cross-device transport, cross-world file or agent sharing and distributed job scheduling. |
| M9 · Ecosystem release | Integrated offline test traverses a separate world, approved data pack, studio, versioned workflow, real receipt, promotion, replay, disposable worktree, and restart. | Native Windows release acceptance and cross-device/real-provider acceptance; no signed or public binary release. |

## Test and reproduce

- `npm test`: core, Git, renderer DOM, real SQLite, loopback transport, packaging fixtures, MCP subprocess and offline ecosystem integration.
- `npm run rehearse`: real link-check receipt without graphics.
- `node scripts/smoke-local-model.js MODEL:TAG --ollama-cloud-disabled`: opt-in live Ollama acceptance with an already-installed local model. The cloud development host had no local model and did not run this test.
- `npm run package:win` on Windows after `npm ci`: assemble a versioned portable build. See [M6 packaging and native smoke](M6-packaging.md).
- `node scripts/restore-backup.js BACKUP_FOLDER NEW_PROFILE_FOLDER`: restore only into a new path. Restored dispatch is paused and queued shifts are cancelled so they cannot accidentally replay.
- `node scripts/mcp-receipts.js APPROVED_PROFILE_DIRECTORY`: optional stdio server for an already-running MCP client. It implements only `receipt_list` and `receipt_evidence`. It does not expose notes, paths, patches, mutation, or execution. Wire it to a trusted client only. The server is not started through the desktop app. Transport and tools follow the [2025-11-25 stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
- Module notes: [Staff](M3.md), [Ecosystem](M7.md), [Multiverse and local network](M8.md).

## Stop and recovery

**Stop All** pauses all worlds and asks managed local inference to cancel. It revokes ephemeral private-worker grants. The receipt remains a review artifact, never a merge or publication. Archiving stops a world without deleting it. The external Ollama daemon is independently managed, so app cancellation does not guarantee immediate daemon termination. A restore never grants a publisher identity or starts a recovered job. Data-only pack hashes detect content changes against an expected digest; they are not signatures or a publisher endorsement.
