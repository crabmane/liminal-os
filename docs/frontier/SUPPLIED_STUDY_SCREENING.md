# Research Institute — supplied-study screening (NF-038 candidate)

Godot 3D: walk to the physical Research evidence desk and press **F**, or open **Local Evidence Review** from the city directory without moving. Choose **Screen supplied studies**. This is a bounded first-pass literature-review screening tool, not a complete review, source-discovery service, or evidence synthesis. The original literal evidence finder and declared-claim comparison stay available. Retail's evidence viewer does not acquire this tool.

Prepare a plain-text packet from abstracts or study summaries you are authorized to use. Type at the end of the draft or use the explicit **Paste packet** button. For example (illustrative, not actual studies):

```text
topic: What results were reported?
include: trial
exclude: withdrawn
study: A
Trial results were reported.
study: B
This trial was withdrawn.
study: C
Protocol only.
```

- The entire packet, including header and source labels, must be at most 32 KiB UTF-8. It starts with exactly the three illustrated field prefixes in order. Topic and include text are required, exclude text may be empty (retain the space after its colon). Each field has a 240-byte limit, no extra leading/trailing whitespace or tabs, and include/exclude may not be identical ignoring case.
- Each of 2–6 studies begins with a reserved line `study: ID`. IDs are user labels, 1–24 ASCII alphanumeric/dot/underscore/hyphen characters starting with a letter/digit, unique ignoring case. The following nonempty plain-text body ends before the next header (or packet end). A line beginning `study:` is reserved. CRLF normalizes to LF; lone CR, hidden/control characters, invalid replacement characters and oversized raw drafts are refused by the existing strict draft component before they enter the display.
- **Screen** evaluates both literal terms independently, case-insensitively within each line using the engine's string-match semantics, not regular expressions. Include-only matches = included; exclude-only = excluded; both = ambiguous; neither = no-match. Topic is displayed but not searched. Verify each category manually, since terms in a negation or different context still count as matches.
- Every supplied label receives its normalized body hash, byte/line counts, category, matching-line count for each term and a bounded first matching-line excerpt citation. Citations are 1-based body line and excerpt start column (Unicode code points, not rendered visual cells). Up to 40 characters before and after the matched text are shown; the quoted substring is exact. Counts are matching lines, not occurrences. Body hashes cover normalized lines joined by LF, omitting the structural LF preceding the next study header; a final LF at packet end remains part of the final body. They are not external file hashes or verified publication citations.
- Coverage counts enumerate all provided studies and exact unique normalized bodies, with duplicate labels linked to the first identical body and excluded from unique-body classification totals. Near-duplicates or independent studies sharing the same body are not inferred. The screen does not infer agreement, contradicting claims, factual truth, publication authorship, study quality, comprehensive source coverage, or a recommendation. There is no internet, provider, model, file, or database call.
- Results are read-only, session-only. Focusing/editing/replacing the input invalidates the result before another copy can occur. Entering this distinct private tool clears the older literal draft; Back, Clear, Close, Escape, or reopening the Research panel discards the screening text/output/undo history. No automatic clipboard read or copy occurs; only the explicit Paste packet button reads the clipboard. Manually copied text leaves the session's control. Deletion from widget memory is not secure erasure.

Actual source verification entry points: `godot --headless --path editions/godot-3d --script res://smoke_research_panel.gd` and `python editions/godot-3d/smoke-city-memory.py /path/to/godot` (physical and directory access, existing claim and retail workflows, reopened process). These are source/headless checks; native graphical/assistive technology, live source discovery, automated synthesis, persistence, comprehensive literature review, and Electron/Godot 2D parity remain open.
