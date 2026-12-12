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
