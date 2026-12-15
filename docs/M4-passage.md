# M4 — Open world: Passage Gate and furnished wings

## Walk out and come back

1. The atrium and the generated wings are one floor on one map. From the Atrium, choose **Walk to Passage Gate**, click the gold gate tile or its sign, or choose **09 Passage Gate** in the directory. You can also move the cursor onto the marker and press E.
2. Keep going east and the cursor is on the passage hub, then in the next wing. Use the arrow keys, the four direction buttons in the Passage Gate console, or click any reachable deck tile; drag, WASD and the wheel move the camera on its own. Gold tiles on a wing's edges are its gates. Three more doorways lead out of the atrium: one further north on the east side and two on the south side.
3. The camera keeps the cursor inside the part of the map the console leaves open, and the strip above the map names the wing. Walk back in through any doorway, or use **Return to the Atrium** in the console, which puts the cursor on the gold threshold tile. The room directory remains an accessible shortcut.

Each wing is a 7×7 deck whose four gates meet a central cross-shaped corridor, so there is always a way through. Wings tile the plane around the atrium's east and south sides; the dome side to the north-west stays empty. Only the wings near the view are in the page: they are built ahead of the walker and dropped behind it. A click searches a bounded area, so it never scans the whole station.

## Decorate a wing

Each generated wing has a gold-ringed nook next to its central corridor. Stand in the wing (E on the ring jumps to the editor), choose Empty, Settee, Fern, CRT terminal or Reading lamp and select **Save wing nook**. It appears on the map and is still there when you walk back or relaunch. It never changes walkability, permissions or project state. The passage hub is not editable.

The local world stores at most 256 occupied nooks across layout seeds. Changing the seed in Layout Studio switches to its own generated map and separate furnishings, and sends a walker who was standing in a wing back to the Passage Gate; switching back restores that seed's furnishings. The current walking position is not saved. Housing Undo and housing JSON import/export still apply only to the layout studio's four slots and chosen seed, not to furnishings in generated wings; bulk nook changes have their own undo, described below. Use Empty to clear a nook. No external data, model or services are needed.

## Furnish many wings at once

Stand in any wing and look under **Many nooks at once** in the Passage Gate console.

- **Furnish the block** puts the furnishing chosen for this wing's nook into every nook of the block around the wing you stand in: 3×3 wings or 5×5 wings. Wings that do not exist (the dome side) and the passage hub are left out. Choose Empty to empty the block.
- **Clear every nook in this seed** empties every furnished nook of the current seed. Other seeds and other worlds are untouched.
- **Undo last bulk change** puts back what the newest bulk change replaced. It is still on offer after a restart. There is one level of undo and no redo: the next bulk change that changes something replaces it, and a change of nothing leaves it alone. A nook you edited by hand after the bulk change is left as you set it, and the console says how many were left alone. Undo is offered in the seed where the change was made.

A bulk change happens whole or not at all. If it would take the world past 256 occupied nooks, nothing changes and the console says how many it would add; the same goes for an undo that no longer fits. One change covers at most 25 wings. The map shows the result at once. The line under the buttons counts the furnished nooks in this seed and in this world.

## Checks

- `node --test test/world.test.mjs` covers the doorways, the wing lattice, bounded click routes, the follow camera, and streaming in the map (wings load and unload along a long walk and the home view is restored exactly).
- `node --test test/wings.test.mjs` verifies real SQLite persistence, seed/chunk/world isolation, server-side bounds, cleared slots, and the rendered path from the atrium through the gate to a saved prop and back, on one canvas. For bulk editing it covers the all-or-nothing rule (including a write that fails part way), the 256 limit, undo across a restart, nooks edited since, a profile from before bulk editing, and the rendered console from a block fill through clear and undo.
- `node --test test/expedition.test.mjs` covers the seeded wing generator and the Passage Gate console.
- `npm run accept:ui` walks 44 tiles east in the real Electron window and checks the same canvas, streaming, median frame time, click-to-walk on a deck tile, one bulk nook change with its undo, and the return.

The DOM tests run through a bridge without a layout engine. Frame numbers come from Xvfb and hosted runners; a real Windows GPU, native keyboard layouts and how the walk feels by hand were not measured.
