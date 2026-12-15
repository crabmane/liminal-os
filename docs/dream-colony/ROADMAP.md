# Implementation roadmap

All milestones start **not implemented**. This is a specification package, not a working application. Update statuses with actual evidence. Security, accessibility and testing begin at M0 and continue throughout; M12 is final hardening, not the first security review.

| Milestone | Deliverable | Exit evidence |
|---|---|---|
| M0 | Foundation and architecture | Repo inventory, official-doc checks, decisions, reproducible dev commands, threat model |
| M1 | Core platform | Persistent database migrations, authentication and typed events tested |
| M2 | Real AI harness | Provider smoke test, scoped tools, durable tasks, approvals, cancellation and budget limits |
| M3 | Agent colony | Three agents, avatar customization, live state events, minimal map and pathfinding |
| M4 | Living world | Construction, functional buildings, deterministic chunk generation and saved modifications |
| M5 | Management | Departments, project/task boards, job priority, real resource telemetry |
| M6 | Memory | Attributed retrieval, ingestion, export/deletion, restart persistence |
| M7 | Automation | Runnable workflow graph, schedules, retries, approval and failure paths |
| M8 | Development tools | Isolated Git workspace, command/test/review workflows and permission checks |
| M9 | Ecosystem | Versioned SDK, manifest validation, restricted sample plugin and local marketplace |
| M10 | Distributed workers | Authenticated worker registration, recovery, ARM64 build and documented Pi test status |
| M11 | Polish | Original assets, audio/lighting controls, keyboard navigation, reduced motion and graphics presets |
| M12 | Hardening | Sandbox adversarial tests, recovery exercises, benchmarks, security review |
| M13 | Release | Reproducible packaging, install docs, E2E results, license audit and release checklist |

## MVP gate (early vertical slice)
A graphical and headless user can launch, configure a real model, create three agents with customizable avatars, create a project, assign real tasks, observe actual execution, collaborate, approve sensitive actions, cancel tasks, inspect logs and recover persistent state across restarts. Implement the minimum world renderer needed for this gate during M3. Do not mark MVP verified if a real provider was not tested.

## Milestone record template
- Status: not started / in progress / blocked / verified
- Scope and changed files:
- Tests run and results:
- Security and accessibility checks:
- Commit identifier (if available):
- Known issues and unverified targets:
- Next step:
