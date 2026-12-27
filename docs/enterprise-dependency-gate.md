# Enterprise development-dependency security gate

The source candidate at `be9330166f2de0fe1d8e23faa8efe9f4e6cb52d9` had a fresh npm audit result of three high-severity dependency-chain entries. The vulnerable node was `htmlparser2/node_modules/domutils@3.2.2`; `htmlparser2` and `linkedom` inherited that audit finding. The six direct advisories were:

- [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), high, excessive CPU in `removeSubsets()`.
- [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr), high, nested feed items multiply media objects.
- [GHSA-qx47-vpjg-465w](https://github.com/advisories/GHSA-qx47-vpjg-465w), moderate, quadratic nested document traversal.
- [GHSA-f3vc-4w2g-4762](https://github.com/advisories/GHSA-f3vc-4w2g-4762), moderate, recursive text extraction.
- [GHSA-5pwf-qwq7-cwxj](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj), moderate, recursive element finding.
- [GHSA-pvqx-4ghw-x6gp](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp), moderate, quadratic node-position comparison.

The audit ranges all end at vulnerable `domutils@4.0.2`. The existing css-select dependency already resolved a patched `domutils@4.1.2`, but the nested old parser dependency could not deduplicate to it. npm registry metadata retrieved 2026-12-25 shows latest `linkedom@0.18.15` still requests `htmlparser2@^10.1.0`; npm audit reports `fixAvailable: false`. The published `htmlparser2@12.0.0` instead requests the compatible `domutils@^4.0.2`, `domhandler@^6.0.0` and `domelementtype@^3.0.0` family. A narrowly scoped npm override pins only linkedom's htmlparser2 dependency to version 12.0.0, so npm resolves domutils to the existing audited 4.1.2. It does not force domutils 4 under parser 10 with mismatched major versions of its dependencies. The override crosses linkedom's declared parser major range; linkedom's adapter specifically uses the Parser callback API and compatibility must be tested, not assumed. Remove/reassess this override once linkedom publishes a patched compatible parser requirement.

No advisory exclusions, omit-dev option, modified audit behavior, or reduced test coverage is used. Both before and after this change the chain is development/test-only, not part of the shipped app runtime. Registry audit of the new lockfile reports **zero vulnerabilities** across all dependencies. Clean `npm ci --ignore-scripts` succeeded with the pinned lock integrity; existing version checks and lock-license check passed (29 packages, no problems); license document regenerated with the repository tool; offline rehearsal passed. Native GUI and exact-head release CI are separate gates.

Full source test run with the override and clean install: 631 tests, 611 pass, one intended skip, 19 pre-existing Discord AF_UNIX permission failures (no other failures). All existing DOM/UI tests ran without edits.
