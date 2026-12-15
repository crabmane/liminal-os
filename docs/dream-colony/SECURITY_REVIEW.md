# Security review (M12)

A review of the Dream Colony as built through v0.41.0, against [THREAT_MODEL.md](THREAT_MODEL.md) and the security rules in [MASTER_PROMPT.md](MASTER_PROMPT.md). Written 2026-12-15.

**This is a self-review.** The project's `security-reviewer` agent could not be started in this session (a plugin hook in the build environment rewrites the agent call, and the environment refuses rewritten calls). An independent review is still owed before PR 17 is merged.

## What was checked

| Area | How | Result |
|---|---|---|
| Dependencies | `npm audit` and `npm audit --omit=dev` | 0 vulnerabilities in both |
| Agent file tools (T2, T17) | New adversarial tests: hard links, FIFOs, devices, Windows and UNC path forms, symlinks part way down | Hard links were written through and a FIFO hung a read before M12; both fixed, each test fails without its fix |
| Key masking (T5) | Test with GitHub, GitLab, Stripe, Hugging Face, npm, OpenAI, Anthropic, AWS and PEM shapes | Five shapes were not masked before M12; fixed. Masking is pattern-based and cannot catch every secret |
| Plugin sandbox (T14) | Hostile modules: a start function that spins, memory grown to its cap, deep recursion, oversized output; the host launched with each wider permission | All stopped, refused or contained, the colony carries on. The host accepted extra `--allow-*` flags before M12; it now refuses anything wider than reading itself, including flags in `NODE_OPTIONS` |
| Backups (T16) | Round trip of an armed colony; hostile backups (trigger, view, table, altered table, wrong schema version, `..`, absolute and `../../` folders) | Before M12 the harness was not in backups at all. Now it is, hostile backups are refused before anything is written, and a restored colony starts with nothing armed |
| Provider checks at use (T7) | A stored remote endpoint or a non-loopback Ollama address written straight into the database | Refused at the next model turn without a network call |
| Crash recovery (T18) | `npm run drill`: SIGKILL at random moments, 3 seeds x 150 tasks | Database intact every time; no write ran twice; damaged databases refused and left unchanged |
| Local API (T6) | Read `src/harness/server.js` | Loopback only, 64-hex bearer token on every request, Host header checked against DNS rebinding |
| Approvals (T3) | Existing tests from M1 to M10 re-run | Single use, bound to the call's digest (and the plugin fingerprint or check definition); a re-planned write asks again |

## Findings

1. **No OS-level sandbox for plugin code (medium, open).** The spec asks for OS isolation or containers for untrusted execution. Plugin code is WebAssembly with no imports (it has no way to reach files, the network or processes), run in a separate Node process under Node's permission model with time, memory and output limits, and refused if that permission model is not in force. That is language-level and process-level isolation, not an OS sandbox such as AppContainer on Windows or namespaces on Linux. It is enough for import-free modules; any future plugin API with imports must not ship without an OS sandbox.
2. **Checks run unsandboxed (low, by design).** A check (T13) is a command the user wrote and confirmed in a native dialog; it runs with the user's rights. Agents can only ask to run a confirmed check by name. The window says checks are not a sandbox.
3. **A restored local-endpoint agent keeps its key variable name (low, accepted).** Restore turns every OpenAI-compatible agent to local only but keeps the name of the environment variable holding its key. A hostile backup could name a different variable and a loopback port; the value would then go to whatever listens on that port on this computer. Reaching it needs a program already listening locally, which already has the user's rights. Accepted; noted here so it is reconsidered if restores ever come from strangers by default.
4. **Backups are capped at 64 MB (low, limit).** A colony with a very long event log can exceed it; export then refuses with a clear message rather than writing a partial backup. Workspace files are not in backups.
5. **Masking is best effort (low, known).** Pattern-based masking stops common key shapes reaching a model or the record; a secret in an unknown shape can still be read by an agent that is allowed to read the file.

No finding allows a model, a plugin, a worker, a backup or the renderer to act without the user's approval, reach the network on its own, or leave its workspace in the tests and reading done here.

## Still owed

- An independent security review (fresh context, not the builder).
- Running the hostile-backup and drill tests on Windows (the hard-link and FIFO tests are POSIX only).
- A real-model task from the window on the owner's PC (the MVP gate).
