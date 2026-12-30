# Station Finder contextual navigation

Selected application results expose an explicit **Open** button, crew results an
**Inspect** button, and district results a **Visit** button. These are keyboard
reachable and use the same existing catalog destination as activating the result.
They do not assign tasks, start work, approve requests, or issue arbitrary calls.

The action is hidden for calculations, command previews and empty results. A
changed query, departed crew member or changed world cannot use a stale result.
The separate boarding card and explicit fixed command confirmation remain intact.

Evidence: source controller tests in test/finder-command-preview.test.mjs and
test/calculator-command.test.mjs; mounted test/station-finder.test.mjs awaits CI.
