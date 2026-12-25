# Enterprise migration and recovery source evidence

2026-12-25 UTC. Candidate `4c4f34e5b9e6566d4965e07fc349d10ba1c71c2a`
(tree `39169b2b1f9fffe4f0f4a14d4caedc7ffdbb20e0`; local tree-equivalent
commit `828a897`). Linux x64 Node v24.24.0, synthetic disposable profiles
only. No native app, actual personal data, cloud inference or external service
was involved. This is not evidence of a previous **released** binary upgrade.

## Actual prior-source database exercise

The following operations were performed against live SQLite files and actual
production Multiverse, Harness, organization, memory, CRM and recovery modules,
using separate worktrees at the indicated revisions:

1. Pre-Enterprise main `d37de415d336de909735bdc31b468b1c1d4c0e66`:
   create a legacy Multiverse, claim a mall project, create a Harness agent,
   Harness project, and agent memory. Close all stores. Reopen the same files
   with the candidate's OrganizationRegistry, Multiverse and Harness. The
   selected profile remains `legacy`, the profile path and project IDs
   are unchanged, and the original agent, project name and memory body read back.
2. Prior staged Enterprise revision
   `da840df73412b4e0ef1f81acbc411e1a5a57fb03`: create two named
   organizations via OrganizationRegistry, select the first, create and
   select a non-default Annex world. Through the older Harness APIs create
   two agents and two projects, one project-specific owner-approved coaching
   memory, one employee-scoped business knowledge record, a private CRM lead,
   queued scripted task, enabled daily-digest workflow and a workspace file.
   Produce an actual selected-world organization backup with the older
   exportOrganizationBackup. Close the old Harness and Multiverse.
3. Use the candidate to reopen the existing organization catalogue and Annex
   profile. Verify selected organization/world IDs; the exact saved coaching
   and knowledge bodies; coaching visible only to its employee and project;
   private knowledge visible only to its employee under explicit private
   review; the CRM lead and revision unchanged; the task remains queued and
   workflow enabled in the original profile. The harness module was opened
   directly, not through a dispatcher, so no queued work ran.
4. Use candidate inspectOrganizationBackup and restoreOrganizationBackup with
   the digest returned by inspection. Require a distinct recovered organization
   UUID, unchanged selected original organization, exactly one paused recovered
   world, restored scoped records/CRM content with freshly minted CRM revision,
   cancelled task and disabled workflow. Require empty recovered project
   workspace, unchanged original workspace file, unchanged queued/enabled
   original state and SHA-256 unchanged for the backup Harness database.
   Close all stores and delete the temporary profiles.

Observed success markers:
`PRE_ENTERPRISE_MAIN_TO_CANDIDATE_OK`,
`EARLIER_ENTERPRISE_SOURCE_REOPEN_OK`,
`EARLIER_ENTERPRISE_BACKUP_RESTORE_SCOPE_DISARM_OK`.

These checks use real previous source data creation, not a newly minted
current-version fixture labeled old. Both producer revisions share the
candidate's stated app version in the repository; the experiment proves
cross-revision compatibility, not a newly released version number or an
interactive installation.

## Existing migration and recovery suites

```sh
node --test test/profile-upgrade.test.js test/harness-upgrade.test.js \
  test/enterprise-recovery.test.js test/enterprise-knowledge.test.js \
  test/enterprise-crm.test.js test/organizations.test.js
```

74 tests passed, 0 failed, 0 skipped. These cover historical captured layouts
and saved rows, Harness schema fixtures, schedule continuity, historical
world recovery, selected-world organization recovery through actual API
boundaries, refusal of hostile envelopes/schema/replaced files, organization
separation, CRM restart and fresh revision, knowledge and scoped recall.
Historical JSON captures reconstruct actual old-source schema/data rather
than retaining the original SQLite file bytes; the separate live prior-source
exercise above supplements that evidence. No migration defect was reproduced,
so no migration behavior or existing tests were changed.

## Still open

Native Electron dialog/startup and true packaged previous-version profile
upgrade on each supported operating system; Godot native previous-version
upgrade and cross-edition data migration; real-device restore/rollback and
normal OS trust/signing path; exact-head platform CI, final release integrity,
publication and live provider acceptance remain separate gates. No stable
release or 100% Phase 10 completion is claimed by this source checkpoint.
