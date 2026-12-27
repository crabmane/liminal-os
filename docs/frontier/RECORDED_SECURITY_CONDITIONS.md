# Security Bureau: review recorded security conditions (NF-047)

This Electron desk projects genuine typed historical Harness events, not fictional anomalies, speculative suspicious intent, a live alarm, or an independently authenticated incident. Open **Audit checkpoint** through the Midnight District, Atrium tools, Station desktop or Finder. Its independent **Recorded security conditions** section has a **Review recorded security conditions** button. Nothing reads the report automatically. Each click reads the current, already-open, uniquely identified physical Harness in one SQLite transaction. It neither starts a runtime nor modifies tasks, approvals, employee policies, workers, files, credentials or event records.

## What is counted

The report identifies the exact contiguous numeric event-ID range reviewed. It groups records by these fixed event-derived categories and provides counts and at most the latest five numeric event IDs per category. Those IDs are references into the existing recorded history, not unique incidents or proofs of current authorization. Some conditions may arise from the same underlying operation.

| Recorded category | Existing typed event and selected condition |
|---|---|
| Approval recorded as denied | `approval.decided`, decision `denied` |
| Approval recorded as void | `approval.decided`, decision `void` |
| Tool outcome: denied | `step.tool`, outcome `denied` |
| Tool outcome: refused | `step.tool`, outcome `refused` |
| Employee tool policy refusal (restricted or stale) | `agent.tool-refused`, recorded restricted-or-stale refusal |
| Private review response refused | `memory.private-review-refused`, recorded tool-request or protocol refusal |
| Plugin execution refused | `plugin.run`, outcome `refused` |
| Plugin run error or timeout | `plugin.run`, outcome `error` or `timeout` |
| Worker enrollment revoked | `worker.revoked`, recorded persisted worker UUID |

Denials, voids and revocations can be normal authorized actions; the record does not identify a person unless that was explicitly recorded, and this report does not attempt that attribution. Provider errors unrelated to the selected categories are not counted. Plugin errors and timeouts may be routine operational failures, not evidence of an intrusion. A revocation record does not establish a hostile worker or whether a worker is currently connected. No actual user, agent, worker, plugin, command, approval, task, path, raw data, credentials, tool arguments or event summary is disclosed by this report. It returns only the exact world/range/count metadata and numeric event IDs.

The desk reads the **latest contiguous 256 event IDs at most**, with a 2 MiB aggregate event text-field byte cap. The backend checks indexed endpoints and the existing SQLite sequence before scanning the bounded suffix; its event decoder strictly checks text type, UTF-8, known typed EventLog payloads and exact JSON encoding, along with selected-family linkage shapes. A malformed or unknown event inside the window, even one that would not match a category, a missing ID or indicated missing tail, an over-limit payload, ambiguous physical Harness or changed scope refuses the entire view. No partial counts or invented zero are returned. Older IDs beyond the selected window were not reviewed. The record limit is an inspected window, not a comprehensive tamper-evident ledger. An actually empty history or a valid inspected window with no selected conditions does not establish that the system is safe. The desk is not an authentication or forensic reconciliation of foreign keys, current permissions, records outside this table, or same-user tampering. The adjacent independently retained audit checkpoint remains its own operation and can be compared separately.

The view is local-only: no new database/service, no model invocation, network request, regular polling, malware scan or other automatic action. Clear security review clears only that section; clear checkpoint clears only the independent checkpoint fields. Route, map, Finder/idle, Stop/Resume and world transitions clear or revoke the old mounted controls as appropriate, including an IPC result held across those transitions. A fresh explicit click is required. Native packaged and Godot integration remain unverified.

## Verified source evidence

- Exact final corrected source `5a8b776837bacf21aa763ffe217d59f1868db676`, tree `19d389404fa715e7121cb88de5e9f45ee936e643`.
- Author related 12/12 (six new security condition source/SQLite/mounted tests and six existing checkpoint tests). Actual offline scripted (not AI) task owner-denied approval, denied tool, unused approval void from employee restriction, refused old tool, restricted provider response, actual owner-approved matching private project knowledge review refusing a tool request, and actual disposable worker admission with persisted UUID/revocation using synthetic platform/key and no external connection. Plugin refusal/error/timeout categories also exercised via explicitly synthetic typed event fixtures; these fixture records do not prove plugin execution. Current DB/WAL bytes remained unchanged by this report. Strict malformed/nonmatching rows, missing range/tail, bounded sizes and IDs, restart, physical aliases and scope drift, actual main IPC/preload source and mounted Station entry, stale same/different route, Finder, held Stop/Resume and world changes, independent checkpoint fields.
- Independent prior exact source review 25/25 and additional actual approval/void/private-review/worker probes plus real WASM plugin timeout and error producer observations. Actual plugin isolation refusal was **not** demonstrated (typed synthetic fixture only). Exact final wording/UI review independently 12/12: no unrecorded actor attribution, policy refusal describes restricted or stale. Backend source unchanged from the earlier approved candidate.
- Exact final full source: 1,569 total / 1,522 passed / 28 skipped / 19 unchanged restricted-host Discord AF_UNIX listen EPERM failures. CORE exit 0. Full restricted-host suite is not green.
- One narrow NF-047-1 criterion verified; standalone 55/400 (13.75%) narrow criteria, zero fully verified features. Automated real suspicious-activity detection, incident investigation/false-positive policies, broader evidence correlation, physical/native package security and resource measurements, and stable release remain open.
