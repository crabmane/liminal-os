# Retained task report checklist (NF-088 candidate)

In Command Mode, open a completed task in the actual task board. If its retained reply contains exactly this data-only format, an optional **Review checklist** control appears:

```text
liminal-checklist/1
- [ ] Read the requirements
- [ ] Inspect the evidence
end-checklist
```

Ask an already configured task agent to return that whole format if desired. This viewer never invokes a provider itself. The original report stays displayed and unmodified. The whole retained report must be LF-only, at most 8 KiB UTF-8, with exact first and last markers and 1–20 labels of at most 240 UTF-8 bytes each. No trailing line, empty label, leading/trailing whitespace, hidden/control characters (including Unicode Default_Ignorable_Code_Point, private-use/unassigned code points), mark-only labels, or duplicate labels under NFC, lowercase and whitespace collapse. Obvious Markdown delimiters/headings/nested lists/rules and URI-scheme patterns are conservatively refused. This is not a comprehensive semantic markup/URL or visual-confusable detector; all remaining labels display literally, with no markup, links or executable interpretation.

Choose **Review checklist** to display labels and toggle session-only review marks, then **Reset review marks** or **Close checklist**. A review mark is not actual task completion, approval, a verified assertion, or permission to execute the label. The current recorded result's provenance is not independently established by this viewer, and task reports may be truncated. Incomplete packets are refused. Marks reset on view refresh, navigation, Station Finder, task selection, world change, or Stop/Resume. After a world change or cleared view, choose the desired task again from the current board. No additional backend, filesystem, clipboard, network, tool, status or approval action is performed.

Source tests use an injected provider fixture through the real Runner and persisted SQLite task record, then mount the real conventional Command panel. This is not live inference, native desktop/assistive technology validation, arbitrary interactive executable artifacts, persistent editing, or Godot parity.
