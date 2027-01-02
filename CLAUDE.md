Rust is the only active edition. Follow AGENTS.md and [the retirement policy](docs/rust/EDITION-RETIREMENT.md) before implementing the existing roadmaps in `editions/rust`.

Read AGENTS.md and docs/BUILD_STATUS.md for the project's rules and verified state.
For the Dream Colony work, read docs/DREAM_COLONY.md first and resume from the last verified milestone there. Project subagents are in .claude/agents/.
For the world's lore (places, people, stories, worlds), start at docs/lore/index.md; its rules are in docs/lore/CLAUDE.md.

For Enterprise District work (organizations, HR, academy, library, treasury, CRM and the other business departments), resume from docs/enterprise/ENTERPRISE_DISTRICT.md and ENTERPRISE_DISTRICT_STATUS.json in that directory.

For Living Hypernet work, resume from docs/multiverse/LIVING_HYPERNET.md and LIVING_HYPERNET_STATUS.json in that directory; the Multiverse roadmap and existing threat model remain binding.

For Infinite City work, read docs/city/IMPLEMENTATION_ROADMAP.md (plan and verified status) and docs/city/CITY_DESIGN.md first. The city contract lives in src/core/city; after changing it run `node scripts/city-contract.js` and `node scripts/city-assets.js`.

For Project Infinity work, resume from docs/infinity/README.md and ROADMAP.md. After a milestone update docs/infinity/MANIFEST.json and run `node scripts/infinity-manifest.js`; it refuses a claim without a proof.
