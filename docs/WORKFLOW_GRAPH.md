# Workflow Graph

From the Atrium, claim a disposable storefront and open **Workflow Graph**. The starting recipe is already in the editor. Use the step cards to edit dependencies, or expand Advanced JSON for direct editing.

1. Save it as a new graph, or edit the name, steps and dependencies and save a revision. Prior versions keep their original content and SHA-256.
2. Preview the scope. The dependency board shows exactly which steps wait on which earlier steps. Previewing does not start work.
3. Approve the exact revision. The checker creates a real Outbox receipt from the sample. The verification and scope branches record separate evidence.
4. Open the linked receipt number in Customer Service and read its patch. Return to the graph and approve or decline. The review survives restart. A stale sample or denied review cannot produce a handoff.
5. The completed run shows the collected receipt and draft fingerprints. Export the local Markdown draft to a new file if desired. Reviewing old runs is read-only.

## Definition and scope

Each recipe contains a name and 5–12 steps. A step has an ID, a kind, and the IDs listed in its `after` array. The only kinds are `check`, `verify`, `inspect`, `review`, `draft`, and `collect`. There is one starting check, one review after verification, and one collection step after every branch. Every draft must depend on review. Missing dependencies, cycles, and arbitrary capability fields are refused.

This is a scoped declarative editor, not a generic executor: no scripts, third-party tools, model calls, network, project writes, patch application, auto-publication or background dispatch. Collection associates a persisted Markdown draft and receipt; it does not trigger a release. Verification checks the stored before/after evidence against the known documentation checker rules; it does not stand in for a live model or a native Windows test.

The run, check receipt, and step evidence update in a SQLite transaction. Replay does not execute steps. A failed storage transaction leaves no partial receipt. Changing the sample before approval makes that review stale. Test with `node --test test/workflow-graph.test.js test/graph-ui.test.mjs`.

## Next Frontier NF-011: card order

The existing Workflow Graph, available from **Station desktop → Workflow
Graph** or the Atrium's Station tools, supports card-order changes in the
Electron edition. On a valid recipe, use a card's **Drag card** handle and
drop it onto another card. The dragged card moves into that target's
former position (before the target if moving earlier, after it if moving
later). The **Move earlier** and **Move later** buttons are keyboard-
accessible equivalents for adjacent moves. The moved card receives focus
and the status line describes the edit. Unavailable adjacent moves are
disabled. Existing Wait for dependency switches, add/remove and Advanced
JSON remain available.

Only an already valid, topologically ordered draft can be moved: every
dependency must stay before its dependent, with the existing starting
check, verification, owner review, drafting and terminal collection rules.
The card operation changes only the array order. It never changes a step
ID, kind, dependency ID or dependency array ordering, adds a capability,
executes a check or bypasses an approval. In a non-topological or malformed
draft, use the existing repair controls or save for validation first; a
successful native save normalizes its order. Invalid moves leave the draft
unchanged.

The changed local draft immediately clears its former scope preview.
**Save new graph** or **Save new revision** is still explicit and uses the
existing native validator and immutable SQLite version. The native
normalizer preserves the requested order when it is valid; old versions
and fingerprints remain intact. Then select **Preview scope** again,
which is refused while the draft differs from its saved revision. The list
offers the latest 20 versions; a previously selected older version that is
no longer listed clears the old preview and selection. The current unsaved
draft is retained with a warning, but requires choosing a visible saved
version or explicitly saving a new graph, not saving a revision without a
parent. New recipe defaults are never treated as an old version's preview. A saved
recipe may traverse independent steps in its new order, but the semantic
dependency graph and all execution approvals remain exactly the same.
Moving/saving/previewing a card never starts work.

Drag input is confined to the current editor/handle session; an opaque
in-memory custom data-transfer marker is compared, never interpreted as a
step ID or external text. Foreign payloads, invalid moves, old drag
sessions, replaced controls, stale advanced edits and project/world/route
changes cannot change the current draft. Drop targets suppress default
browser drop behavior. Unsaved graphs remain in the existing renderer
draft cache scoped to world and project, not persisted by the drag itself.
A route replacement discards its prior preview. Old or delayed save and
preview replies cannot overwrite a newer local draft. Graph panel
construction now registers actual button callbacks without invoking the
Station's immediate action function during construction; merely opening
the graph sends a read-only list request, not a save, preview or run.

Verified source coverage:

- A valid independent reorder retains exact IDs, kinds and dependency
  arrays and persists with the chosen normalized order in a new immutable
  SQLite revision; prior content and fingerprint remain intact on close and
  reopen. Cycle, missing dependency, invalid gate, malformed or stale
  select/drop/keyboard control and forged drag metadata are refused.
- Actual Linkedom graph cards, save and preview buttons exercise local
  pointer-event/keyboard-equivalent behavior, no implicit work, held old
  save/preview replies and stale preview approval. Actual mounted Station
  desktop launcher uses real disposable SQLite graph actions, observes no
  render-time write/run, preserves an unsaved order over passive refresh,
  and rejects controls from replaced projects (including ABA) and a world
  switch during a held later refresh.
- Existing shared Godot/Electron parity suites (240 definitions, 94 runs,
  108 old edit operations) and review/decline/rollback/replay tests remain
  unchanged and pass. Test:
  `node --test test/graph-card-order.test.mjs test/graph-card-station.test.mjs test/workflow-graph.test.js test/graph-ui.test.mjs`.

This is a bounded ordering operation for an existing local graph editor,
not a general visual edge-drawing workflow builder. Native graphical drag
gesture, screen reader/controller, installed packages, new Godot drag
controls and broader Automation Factory acceptance remain unverified.
