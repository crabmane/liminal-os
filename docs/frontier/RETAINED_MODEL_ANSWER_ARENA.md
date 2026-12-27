# Model Research Laboratory: retained answer comparison arena

In Executive Headquarters, **Open retained answer arena** displays the
current world's Harness projects (up to the first 100). Select a project
explicitly and load its latest 20 completed root task records within the
latest 10,000 task row IDs. The list shows actual task/employee identity,
title and a digest of the retained title and goal. It does not show the
goal, system prompt, provider configuration, endpoint, credentials or
answer text. Invalid or unsupported records are counted as unavailable;
older history may be omitted.

Select two to four distinct employees' answers to the exact same retained
title and goal. Enter an independent expected answer (plain text, 1–8192
UTF-8 bytes, whitespace matters, no secrets). One bounded SQLite read
snapshot rechecks the selected task records and candidate revisions. A
candidate must be a root task completed with a unique dispatch reservation,
one returned model step and canonical created/running/done records in
order; usage must agree with the retained step. The five evidence event
wall-clock stamps must be nondecreasing in event ID order, creation
event at or after task creation, and model-step time at or before the
recorded finish, at or before the terminal event. Equal millisecond
stamps are valid, as are distinct producer clock reads. Clock rollback
or impossible chronology excludes the record rather than inventing
a timing tolerance. This is consistency, not measured benchmark time. No tool calls, approval,
delegation, recalled message, private/business context, protocol error or
additional attempt qualifies. Only direct recorded providers are supported;
worker-origin and legacy ambiguous records are excluded. The system
message body is never fetched. The sole retained user goal and sole
assistant result must agree exactly with the task; proof exceeding
reviewed row/byte limits fails closed.

The result provides exact equality against the user's independent answer,
byte counts, SHA-256 digests, recorded provider/model identity (scripted
is explicitly not AI), and recorded step token counts and duration with
the reported/estimated usage label. Provider/model attribution comes from
the historical event, not current provider configuration; no provider is
contacted. Equality is not quality or credibility; the same goal does
not establish equal system prompts, hidden context, model versions,
runtime conditions, cost or a controlled benchmark. The feature is
read-only and does not rank or select agents, change tasks, approve
anything, send content, award XP or retain the user's expected answer.
No authority is gained. Hashes are local identifiers/evidence, not
signatures or resistance to arbitrary same-user database forgery.

The existing unique physical current Harness scope is checked before and
after the read. Requests are strict own-data snapshots before scope
callbacks, preventing accessors/proxies and repeat reads. The renderer
binds the explicit project, selected task evidence revision, expected
answer digest/length and exact result; unexpected metadata fails closed.
Changes to input/selection, project, route, Finder, Stop/Resume, refresh,
world switch, actual Palm Court/employee orientation covers and detached
controls invalidate stale comparisons, including same-route cover/wake. No model,
tool, network, new filesystem access or second database is used.

Tests use actual local SQLite Runner scripted tasks and an injected
adapter fixture, not actual live model calls. Evidence reopens from disk
and undergoes hostile record/request tests and actual mounted HQ
interaction. Native graphics, real model accuracy/latency/billing,
controlled live comparison and Godot parity are not verified by this slice.
