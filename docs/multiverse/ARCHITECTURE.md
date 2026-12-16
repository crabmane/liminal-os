# Multiverse architecture and boundaries

## Current baseline

Electron is the established feature baseline and Godot is a separate preview. Electron already has a Node/SQLite harness and explicit tool approvals. Godot uses its own profile and supports scoped local recipes, advisory model jobs and fixed Ollama/Anthropic/OpenAI endpoints. It does not yet consume the same headless runtime or database. Neither edition should silently open or migrate the other's live profile.

## Implemented world/travel seam

Godot now loads an allowlisted bundled graph by world ID. The local profile stores a versioned travel ledger keyed by traveler, while the task board and provider permissions remain in their existing separate records. Journey records are reconciled against current system time on reopen. This is a local navigation simulation, not synchronization between devices or a background runtime service.

## Proposed seams

- **Persistent LIMINAL CORE:** one authoritative agent/project identity, task lifecycle, memory scope, provider choice, permission ledger, receipt and event stream. Adapt the existing headless harness before considering a replacement. Design a versioned typed transport; default to same-device IPC, not a listener. An exact request fingerprint binds a decision to provider, destination, scope and input; no transport allows raw shell or arbitrary IO.
- **World/scenes:** load from a versioned registry by non-path world ID. One active world renderer should suffice; background execution belongs to the runtime. A package's declared capabilities describe a request, not a grant. Start with built-in/data-only worlds; externally supplied scripts, paths, plugins and integrations remain untrusted.
- **Travel:** the first slice is mall hub → ETERNAL TRANSIT → SOMNIA, with persisted traveler/world identity and a route back. Display a journey as navigation/a simulation, not proof of model work. Changing worlds does not start, approve, cancel or rewrite model tasks, change file access, or copy credentials or memories. The same local records remain the source of truth.
- **Time:** system time is the wall-clock source for timestamps; environmental time or weather is a separate projection. Measure short intervals using a monotonic timer when available. Persist only necessary journey data, clamp predictions on resume, and show fictional time as fictional. No dedicated background service is assumed.
- **Safety:** local default; fixed/selectively approved providers; no implicit egress, public exposure, Git publication, payments, or executable extensions. Keep credentials out of saves, event logs, artifacts and commits. Preserve capability gates on any adapter migration. File import/export, model approval, and installation remain separate decisions.
- **Verification:** add isolated test fixtures and a restart check. Compare task and credential scope before and after travel, assert zero provider dispatch, and report which tests rely on simulated providers instead of real inference. Keep build acceptance separate from interactive reliability and physical-device verification.
