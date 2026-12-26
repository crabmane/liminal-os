# AI University — owner-authored local practice case (NF-027 slice)

Electron: **Infinite Mall → Ecosystem Wing → Academy / Practice evaluation · one local case** (also Station desktop → Ecosystem Wing, or Atrium → Ecosystem). This is a separate session-only exercise, not the sealed studio holdout assessment.

Use the empty template, or paste one compact synthetic case. Supply **your own** expected outcome before reviewing. The checker does not generate expected answers. For example, the following deliberately simple fixture checks one renamed guide while preserving a valid link:

```json
{
  "format": "liminal-academy-evaluation-case/1",
  "id": "example-orientation",
  "readme": "# Example\n[Status](docs/status.md) and [Entry](docs/old.md)\n",
  "docs": [
    { "path": "docs/status.md", "text": "# Status\n" },
    { "path": "docs/guide.md", "text": "# Quick Start\n" }
  ],
  "expected": {
    "disposition": "review",
    "missingCount": 1,
    "output": "# Example\n[Status](docs/status.md) and [Entry](docs/guide.md)\n",
    "targets": ["docs/status.md", "docs/guide.md"]
  }
}
```

1. Enter the fixture and independent expectation. All filenames are virtual, in-memory keys, not local filesystem references. Do not paste real private project data or credentials.
2. Choose **Review practice case**. The native process validates one versioned JSON object, sorts the virtual file keys, and returns its exact normalized text and SHA-256. It does not run the checker.
3. Inspect the entire normalized case and acknowledge the exact practice run with the checkbox. Choose **Run reviewed practice case** within 60 seconds, while dispatch is enabled. The native review is bound to the current world, owner window, Mall instance and organization. It is single-use; a new preview, world change, Stop All or shutdown invalidates it.
4. Compare the four pass/fail checks, actual disposition, actual missing count, and source/proposed-output digests. A bad expectation is a legitimate failed practice result, not a runtime error. Use the read-only JSON fields to copy the portable case or report manually when needed. There is no automatic clipboard write or file export.

`review` means a nonempty exact in-memory staged patch. `choice` means the production checker abstained because multiple candidate guides exist. `blocked` means no safe patch. `output: null` means no staged output or patch; `targets: null` means no after-list. Non-null `targets` specify every expected ordered post-check target, all of which must exist. This is a comparison against one deterministic documentation repair checker, not a general model evaluation dataset or quality benchmark.

## Boundaries

- Input and normalized copy maximum 32 KiB UTF-8; at most eight unique virtual `docs/<slug>.md` filenames and 4 KiB per nonempty text field; LF-terminated README and expected output; bounded count and target list. Exact fields, duplicate JSON keys, invalid Unicode/control characters, suspicious known credential patterns and unsafe virtual paths are rejected. Secret-pattern detection is not comprehensive.
- Preview/run are scoped native IPC operations, read-only with respect to existing SQLite stores. The evaluator reuses the same production `stage()` and comparison predicates as the bundled Academy holdouts. No files are read or written, no subprocess/tool/model/API/network access occurs, and no task, enrollment, certification, promotion, permission, agent or budget is changed.
- This case is session-only; closing/rebuilding the panel, changing scope or restarting discards the unsaved case. A preview is kept in volatile main-process memory for at most one eligible run (with access limited to 60 seconds); replacement, shutdown and scope clearing discard it. Manual copying is explicit. The normalized case and report are unsigned; hashes establish correspondence, not trusted authorship or accredited evidence.
- The report is not accepted as sealed Academy evidence, never awards XP/certifications, and does not fine-tune model weights. Existing bundled fixture digest and assessment acceptance are unchanged. Broader dataset collections, persistence, model benchmarking, actual training, Godot parity and native graphical/platform/accessibility checks are not demonstrated by these source tests.

## Validation

`node --test --test-concurrency=2 test/academy-practice-case.test.mjs test/ecosystem.test.js test/m9-offline.test.js`: actual SQLite fixtures, production checker review/choice/blocked outcomes and deliberately wrong expectations, existing sealed assessment/promotion, actual Station DOM route, exact native handler/preload scope and approval, stale controls/late results, input rejection, unchanged project file and SQLite changes. This runs Node/DOM tests, not a packaged application.
