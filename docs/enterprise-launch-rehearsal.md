# Enterprise launch rehearsal: actual offline integration

Candidate baseline: `be9330166f2de0fe1d8e23faa8efe9f4e6cb52d9`
(tree `06cdfc199b469b06b1e19d03ef62f9359d632ec8`). The runtime
is unchanged; the additional acceptance test uses real disposable local SQLite
organization and world profiles, the production desktop action closures and
Harness Runner.

`node --test test/enterprise-launch-rehearsal.test.js`

1. Make/select a disposable organization and project. Enter a synthetic owner
   brief in its workspace and approve the same project-scoped knowledge record.
2. Configure four fixed scripted (not AI) providers through the trusted test
   Harness. The normal renderer exposes only the built-in scripted demo; this
   does not add arbitrary script configuration to the desktop.
3. Reject the first launch-plan confirmation (no workflow created), then review
   and confirm the exact plan. Saving alone creates a disabled, unscheduled
   workflow. Explicitly start it: no task runs before intake approval.
4. Approve intake, then use the real workflow and tool approval actions.
   Each scripted stage reads its local prerequisite file(s), obtains exactly
   one pending write approval, and writes its actual artifact only after that
   approval. The real Runner records permitted knowledge references. The four
   output bytes are verified: research.md, campaign.md, index.html, review.md.
   They are explicitly labeled synthetic scripted drafts, not market evidence.
5. Review the actual campaign bytes and record an accepted-for-draft decision.
   Preview a separately owner-authored HTML draft; cancel the first native
   confirmation callback and verify no output file. Confirm a second exact
   preview and verify the saved website-draft.html SHA-256.
6. Define a bounded check using the trusted Harness (the renderer cannot
   define checks without a main-process confirmation). Run the real Node
   subprocess through the Lab action to hash all five artifacts and validate
   exact expected bytes. Inspect actual stored pass and zero pending tool
   approvals via the Engineering Evidence action. It still explicitly does
   not certify source revision, release readiness, or visual quality.
7. Explicitly approve final draft review. Verify four completed tasks and
   fourteen scripted steps, zero model tokens, no model usage groups, and
   unknown/unreported API cost (`null`, not a bill or savings claim).
8. Close the actual hub and world stores. Reopen the same selected org with
   dispatch paused: workflow done state, usage, reviewed campaign, check
   evidence and all artifact bytes persist.

The test refuses non-scripted providers before invoking the actual adapter.
It uses no external market research, live LLM, outreach, payment, deployment,
or publication. Native approval dialogs are represented by main-owned
confirmation callback fixtures. Related security integration separately
exercises recovery into a new paused isolated organization, not a normal
reopen (workspace artifacts intentionally excluded from recovery).

This is source-level end-to-end offline evidence, not complete live launch
acceptance, native graphical acceptance, a release, or a stable build.

## Measured on this source checkout

Combined launch, knowledge, engineering evidence, campaign, website and
security-gate tests: 22/22 passed, including the new integrated rehearsal.
`node src/core/rehearse.js` exited 0. Full `npm test`: 632 total,
612 passed, one intended skip, 19 unchanged Discord AF_UNIX socket
permission (EPERM) failures in this sandbox; not a full green run.
