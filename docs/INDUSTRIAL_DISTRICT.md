# Industrial district · Brief foundry

## Run a production line

1. In Electron, open Command Mode and select or create a project and agent. Use a disposable project for a first run. A configured provider may send data off the machine and incur charges. The built-in demo is scripted (not AI) and may request a separate test file write.
2. Choose **Open the Automation Plant**. In New workflow, choose **Brief foundry**, a project and an agent. Create the workflow. Creation starts no tasks. The default recipe has no trigger or schedule.
3. Select a machine on the conveyor map with the pointer or Tab and Enter to inspect its route. Use **Stations** below the map to change its dependencies, agent, instructions or retry policy. Use **Export workflow** to reuse the blueprint. Review exports for private text in your goals.
4. Enter a short brief, such as “Design an after-hours station directory that works offline and supports keyboard navigation.” Choose **Run now**, then **Inspect run**. Check the input and assigned agents before approving intake. Refusing stops the default line before any agent task.
5. The extractor feeds the scope and risk benches. Both reports feed assembly. Quality control compares the result with the initial request. One agent processes its queue serially. Assign different agents to the two benches to allow concurrency under the current runner limits.
6. Inspect the assembler and quality control output before approving the storage gate. Approval adds a bounded summary to project memory. Refusal leaves run history and normal task records intact. This gate governs the workflow archive only. It does not revoke task permissions, prevent automatic task memory or replace individual tool approvals. Agent instructions to avoid tools are guidance. Use appropriate provider and project permissions.
7. Reopen a run through **Runs → Details**. Its map uses the saved revision even after the blueprint changes. Status indicators on the editable stations apply only to matching revisions. Cancel an active run from its details.

## Recover a saved layout

1. Open a workflow and choose **Runs → Details** on one of its ten most recent runs. Expand **Compare stations and recover**. Read the changes from that run to the current blueprint. The comparison lists changed fields and connections without repeating private instructions or results.
2. Give the copy a unique name and choose **Save disabled copy**. The original stays open. Recovery needs the same project and active agents. The copy keeps station definitions, including goals and agent assignments. It starts without input, outputs, approvals, history, schedules or triggers.
3. Open the new workflow from the list. Check its agents, goals and any repository actions against the current project. **Run now** works manually even with automatic starts off. Prior work, file changes and charges stay in place.

## Reading the instruments

- A belt connects actual dependencies. Movement indicates a completed upstream station feeding a running destination. No animation dispatches work or measures bytes transferred. A queued task can belong to an active station.
- The window covers up to 20 recent runs of this workflow across revisions. Mean completed time includes human waits. A workflow with a continue-on-failure rule can finish with failed stations. Check each station for errors.
- Attempt totals include linked retries, exclude delegated child tasks and reflect recorded model usage only. Estimates are flagged. Dollar cost is unknown. Agent labels reflect the current roster.
- Existing Harness limits apply. Quoted inserts are clipped to 1,500 characters each, rendered goals to 4,000 and archive reports to 1,200 per station with a 7,900-character body limit. Use short briefs and inspect source outputs.
- The editor, CLI template `brief-foundry`, physical Automation Plant and desktop all use the same Harness workflow records. This slice adds no database, listening service, permissions, background worker or cross-edition writer.

## Roadmap

This is the first Electron production line. Later work includes a separate recreational construction mode, 3D logistics and reviewed read-only edition contracts. The simulation must never authorize real work.

Run `node --test test/harness-automation.test.js test/automation-ui.test.mjs` for workflow and window DOM coverage. The native acceptance script checks a real Daily digest belt and archive machine in the existing packaged workflow journey.

## Project territories

In Command Mode, create or select a project under **Project territories**. Each hex filters the task board to that project and clears any department filter. It leaves task drafts and project assignments alone. The project summary uses the entire recorded task ledger, including rows outside the recent task list. It counts open work by state, lists assigned agents and shows measured or estimated token usage. Done counts refer to recorded tasks. There is no inferred deadline or project completion percentage.

Choose **View production lines** to open the project's workflows. Approvals across the world stay visible. **Show all production lines** clears the filter. These actions start no work. The territory layout is automatic and uses existing project IDs. Placement and custom boundaries remain future work.
