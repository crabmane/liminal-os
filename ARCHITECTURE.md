# LIMINAL OS architecture

This file is an index. The architecture is described where it is kept up to date.

| Part | Where |
| --- | --- |
| Editions, worlds and the boundaries between them | [docs/multiverse/ARCHITECTURE.md](docs/multiverse/ARCHITECTURE.md) |
| The AI harness (agents, tasks, approvals, memory, plugins, workers) | [docs/dream-colony/ARCHITECTURE.md](docs/dream-colony/ARCHITECTURE.md) |
| Living Hypernet: real projection and fictional projection | [docs/multiverse/LIVING_HYPERNET.md](docs/multiverse/LIVING_HYPERNET.md) |
| The Infinite City: one contract, three readers | [docs/city/CITY_DESIGN.md](docs/city/CITY_DESIGN.md) |
| The Infinite City: what it may touch and what it treats as hostile | [docs/city/SECURITY.md](docs/city/SECURITY.md) |
| Plugin SDK | [docs/PLUGIN_SDK.md](docs/PLUGIN_SDK.md) |
| Threat models | [docs/dream-colony/THREAT_MODEL.md](docs/dream-colony/THREAT_MODEL.md), [docs/multiverse/THREAT_MODEL.md](docs/multiverse/THREAT_MODEL.md) |

Rules that hold everywhere: the window is unprivileged and reaches the main process through one
allowlisted call; the harness is the only place work is executed; every shown state comes from a
recorded event or is labelled a simulation; each edition keeps its own profile.
