# Multiverse development status

## Audited starting point

- `main` at `006c843f67eb56b28b92c35badea1c1bc2435ba5` already contains the live local clock and lighting via PR #19.
- [PR #20](https://github.com/crabmane/liminal-os/pull/20), baseline head `1cd4305847963b3518539ad0d7c0a55db5fe2b79`, was open at audit. It adds the Godot edition, local Archive, offline command board, approval-gated Ollama/Claude/GPT review tasks, navigation and separate profile. Claude/OpenAI authentication and live inference are not established by the provider fixtures.
- On that exact baseline head, [Godot preview builds](https://github.com/crabmane/liminal-os/actions/runs/49907169242), [Linux acceptance](https://github.com/crabmane/liminal-os/actions/runs/49907169182), and [Windows acceptance](https://github.com/crabmane/liminal-os/actions/runs/49907169231) passed. Electron macOS ARM64 passed; [Intel Mac window acceptance](https://github.com/crabmane/liminal-os/actions/runs/49907169196/job/153810062052) failed the median step-to-frame threshold (67 ms vs. under 50 ms). This is not verification of later heads, hands-on hardware, or notarization.
- Existing references: [Godot parity checklist](../GODOT-PORT.md), [Dream Colony](../DREAM_COLONY.md), [build status](../BUILD_STATUS.md).

## Implemented first slice (Godot source preview)

Use the header’s World Directory or the Hypernet district button to board from the original mall to ETERNAL TRANSIT and then onward to SOMNIA. Select yourself or a crew member; each rider has an independent timed journey and saved location. Travel uses device wall-clock time and reconciles an overdue arrival after reopening. Journal entries are scoped to three SOMNIA research sites; Archive and Command Mode are still shared and accessible at every stop. This does not install external worlds, run a model, modify a permission, or change the existing task queue.

Godot 4.8 headless main-scene smoke verified route rejection, independent traveler arrivals, no duplicate arrival after reconciliation, a full return trip, saved location and field note after reload, and unchanged task records. The same source also retains the earlier synthetic loopback provider smoke. Exact-head hosted packaging for this new slice is separate from the audited baseline above.

## Next independently testable expansion

Separate the existing scoped task/approval ledger from the scene lifecycle behind a typed runtime adapter. Introduce persistent agent model defaults without reading credentials, preserve task-specific overrides, then verify crash recovery and world-independent result receipts.

Full shared-runtime parity, Electron save import, live provider tests, multi-agent orchestration, executable extensions, external worlds, and production distribution remain open. Record subsequent verified outcomes here or in the linked implementation evidence, rather than marking untested phases green.
