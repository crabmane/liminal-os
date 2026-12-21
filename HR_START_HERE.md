# LIMINAL OS • HR Department

**Open 07 Residential District → HR Department.** Choose a lead and specialty, hire a sub-agent, and open **Assign task** to bring up their Command Mode task form. The desk shows assignments, completed tasks and recorded tokens. Estimated usage is marked.

## Try the Windows preview

1. Install Node.js 24. Extract the whole source ZIP to a new folder and close any running copy of LIMINAL OS.
2. Run `Setup-Windows.cmd` once. Setup downloads the pinned Electron runtime and dependencies and runs the tests.
3. Run **`Start-HR-Preview.cmd`**. This launcher uses a separate, persistent profile in `%LOCALAPPDATA%\LIMINAL-OS-HR-Preview`. Use it each time you return to the preview.
4. On a fresh profile choose **Set up a lead**. In Command Mode choose a configured provider or **Scripted demo (not AI)** for an offline walkthrough. Select **Create starter crew**, then create a project under **Give a task**.
5. Open **HR Department**. Choose the lead, enter a unique name, choose a specialty and click **Hire sub-agent**. To hire another, expand **Hire a sub-agent** again.

You can also place the HR building in a generated wing. The illuminated badge opens the same staffing desk. The Staff Tower remains separate.

**Before using an existing profile**, make a backup with the previous build and close other copies. The regular launcher uses your usual profile and upgrades each opened world's harness database to schema 9. Older builds refuse the newer database. Keep the pre-upgrade backup for rollback.

## Hiring and firing

- Hiring creates a new agent with the lead's desktop-supported provider. It copies no private memories, department memberships or approvals. No model call or task starts on hire. Other agents in this world can delegate to the hire by name.
- **Fire** opens a review. Check the task titles and owners, including delegated child tasks and parallel tasks in affected workflow runs. **Keep** backs out. If the work changes, reopen the review.
- **Confirm firing** cancels the affected work, voids pending task approvals and disables affected workflows. Any waiting caller receives the cancellation. Prior file changes and provider charges remain. A remote provider may continue processing a request it already received.
- **Former staff → Rehire** restores the same identity and history. Cancelled tasks stay cancelled. Review paused workflows before enabling them again. The original agents are protected from firing.

## Godot 2D

Open `editions/godot/project.godot` with Godot 4.8 and run the main scene. This edition has a separate saved profile. Make a recovery copy before trying it on an existing colony. The Windows preview launcher above isolates Electron only.

Open **Residential → HR Department**, choose June, Kit or Moss as lead, then enable the local actions you want in **Crew Permissions**. Assign tasks from **Command Mode**. The lead is recorded on the staff file. Godot uses explicit task assignments with local permissions and consent. It has a shared limit of 16 custom crew files, including travelers and former staff.

Finish or cancel a running reply before dismissal. Confirming closes the hire's queued tasks and revokes the corresponding worker ticket and permissions. Other crew members' dependent tasks stay blocked if their prerequisite was cancelled. Rehiring leaves permissions off. The separate 3D preview is unchanged.

## Apply just the update

The ZIP already contains the changes. Use the separate patch only for an existing checkout. The base is `63de22d3bcf5cd90431771deba494ad13ca43f59` on main, after PR #127. Keep the patch outside the checkout. From a clean local branch, adjust the file path as needed.

```sh
git apply --check ../LIMINAL_OS_HR.patch
git apply ../LIMINAL_OS_HR.patch
npm ci
node node_modules/electron/install.js
npm run check
```

Only apply the patch if the first command passes. Applying it locally publishes nothing.

## Verification

The Linux source checks cover hire, assignment, dismissal, cancellation, denied and stale actions, workflow handling, saved history, the buildable office, and rehire. The Windows-only process test was skipped on Linux. The worker address picker falls back to this computer when the OS prevents network adapter discovery.

The standard Electron launch could not acquire its single-instance socket in the test environment. UI checks used a disposable profile in an isolated test copy with that startup check omitted. The delivered app retains the lock. Windows startup and live model inference were not tested. Godot chat and worker transport checks used synthetic loopback replies.

To repeat the focused checks from the project root, run the following commands.

```sh
node --test test/harness-hr.test.js test/hr-ui.test.mjs test/construction-ui.test.mjs
godot --headless --path editions/godot --script res://tests/hr_smoke.gd -- --hr-smoke
godot --headless --path editions/godot -- --smoke
```

Use `npm run accept:ui` on a desktop with a display for the full window rehearsal.
