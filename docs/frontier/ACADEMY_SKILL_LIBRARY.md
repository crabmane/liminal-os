# AI University — pinned Skill Library reference review (NF-021)

Electron entry: **Infinite Mall → Ecosystem Wing → Academy → AI University · Skill Library**. The Station desktop launcher and Finder (`>ECO`) open the same existing Ecosystem Wing; no world traversal or provider access is needed.

This is a local, read-only library of saved procedure references, not an agent-tool registry or executable skill installer. It reuses the existing immutable Exchange data-pack history in `ecosystem.sqlite` rather than duplicating a database. The existing Skill Registry implementation performs the actual local scan and version diff on exact saved text in a new transient instance. It is not given authority to approve or load capabilities and no run is stamped.

1. Use the existing **Exchange · data packs** to install a reviewed schema-1 plain-text reference pack, with the exact allowed data permissions (`notes:read` for `.txt`, `template:read` for `.md`). You can create versioned procedure references there before reviewing them. Installed records are append-only; changing a reference requires a new pack version.
2. In the Academy's Skill Library, choose **Load saved skill references**. Up to twelve validated saved pack versions on a bounded page appear, including historical ones. Each lists its virtual flat text asset names, never filesystem paths. Use **Next saved skill versions** if needed.
3. Select one exact pack version and asset. Optionally select another version of the same pack and exact asset on this page for a pinned comparison. Check the read-only review acknowledgment and choose **Review saved skill reference** within 60 seconds. No project workspace, real filesystem path, agent task, external website, API key, network request or language model participates.
4. The selected saved manifests are reread and revalidated against the version and stored SHA-256 recorded in the page. The Skill Registry scans each selected text with no permitted URL hosts. The result shows the pinned manifest hash, procedure SHA-256 and copyable plain text if no configured findings or unsafe text condition is present. Otherwise it withholds the whole affected text/hash and shows only bounded pattern type, severity and line numbers, not matched values, hostnames or scanner messages. A clean comparison shows added/removed line text and counts from the real Skill Registry `diff`; if either selected text is withheld there is no comparison. A no-findings result is not a safety certification, approval, training, or evidence of execution.

## Security, scope and limits

- Owner-visible local-only world/organization/window/instance and already open Ecosystem database. One page per read, twelve versions plus bounded lookahead, at most eight allowed flat text assets per manifest, 32 KiB strict UTF-8 manifest and 4 KiB selected asset. Existing canonical pack manifest and persisted SHA-256 must agree; duplicate JSON properties, unsafe IDs/paths, missing/version-changed records, malformed or oversized fields fail closed. No generic file read or external content retrieval.
- Exact native page issues a volatile single-use 60-second monotonic ticket. Review requires the selected exact listed assets and explicit approval flag. New page, scope change, accepted next-launch organization selection, Stop All or cleanup invalidates it. Renderer additionally checks the mounted route/operation/world, exact selections and returned hashes; explicit same-route Finder reopen immediately removes the prior private library controls/result before the replacement Ecosystem snapshot loads. Late callbacks and old approvals cannot issue or display a stale review.
- Scanner policy is conservative and incomplete: any finding is withheld (including URL policy findings), and extra control/hidden text and known-secret redaction checks refuse disclosure. Neither a clean result nor an existing Exchange installation constitutes privilege approval, authorization or validation of a claim. Existing Exchange remains the owner-visible data-only installation path, not an agent capability. These are owner's retained records, not an agent recall interface or multi-tenant access grant.
- No new persistence schema: the source reference pack versions survive restart in the existing database. Review/selection/diff is transient; manually copying plain text is deliberate, no automatic clipboard or file write. No model usage, budget charge, task dispatch, provider approval, promotion, XP, employee modification, plugin install, or execution.

## Evidence and remaining work

Source tests exercise the actual SQLite installation/history and reopen, genuine registry scan/diff, explicit selection and withheld secrets/URLs/control text, exact scoped one-use ticket and malformed DB/manifest refusal, no-write counts, actual Station Academy panel and Finder same-route held review, and actual main handler/preload scope. Existing sealed Academy practice/holdouts and Skill Registry restore/quarantine tests remain unchanged. The exact native cleanup fixture includes the new service and asserts every previous cleanup still runs, even when any individual clear throws.

Run:

```
node --test --test-concurrency=2 test/academy-skill-library.test.mjs test/skill-registry.test.js test/ecosystem.test.js test/academy-practice-case.test.mjs test/station-finder.test.mjs test/kick-native-consent.test.js
```

This verifies one bounded useful skill reference library operation. A durable composable agent capability registry, explicitly authorized execution and per-run provenance, installation/assignment through HR, skill progression/certification, cross-page version comparison, native GUI/accessibility/device performance and Godot parity remain open. No claim of model improvement or actual fine-tuning.
