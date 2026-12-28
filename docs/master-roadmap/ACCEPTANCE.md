# Acceptance and release gates

For each feature record: ID, existing implementation evidence, owner, dependencies, threat model, test commands, platform results, PR/commit, artifacts, remaining blockers. Mark complete only when its declared gates pass.

- Foundation: clean install, first launch, restart, upgrade, uninstall, offline launch and recovery tested; signed release artifacts and checksums where applicable.
- Shared runtime: equivalent functional workflows across editions, one authoritative state store, versioned API, migration and rollback tests.
- AI: real local and cloud provider calls with user consent, offline fallback, cancellation, resource limits, job persistence, memory provenance and deletion.
- Security: deny-by-default scopes, injection and path traversal tests, secrets redaction, approval enforcement, plugin isolation, audit and emergency stop.
- Productivity: end-to-end real operations with failure recovery, no decorative-only dashboards.
- World: deterministic seeds, persistence, direct navigation, simulation labels, accessible controls, measured frame times and memory.
- Distributed: authenticated pairing, revocation, encryption, conflict handling, offline recovery and worker cancellation.
- Production: cross-platform matrix, physical hardware evidence where required, accessibility checks, performance baseline/regression budgets, backup restore, release documentation.

## Reporting template
Phase / feature ID / status / acceptance evidence / tests passed and failed / platforms tested / commit and PR / artifact links / risks / blockers / next actions. Distinguish source candidate, preview artifact, verified installer and stable release. Never infer completion from a README alone.
