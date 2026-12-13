# M4 — Passage Gate and furnished wings

## Find the gate and return

1. From the Atrium, choose **Walk to Passage Gate**, click the gold gate tile or its sign, or choose **09 Passage Gate** in the directory. A walker can also stand on the marker and press E.
2. The main mall canvas changes to the passage hub. Use WASD or arrow keys while the wing map is focused, the direction buttons, or click a reachable floor tile. Move onto a gold edge gate and use its direction again to cross into the next wing.
3. Use **Return to passage hub** from any wing. At the hub's center, choose **Step through Passage Gate to atrium**, press E with the map focused, or click the highlighted center tile while standing on it. The atrium walker returns to the same gold threshold tile. The room directory remains an accessible shortcut.

Only the current 7×7 wing is drawn. All four gates connect to a central cross-shaped corridor within a chunk. The procedural map isn't seamless whole-mall streaming: the gate is the transition between hand-built atrium geometry and the generated canvas.

## Decorate a wing

Each generated wing has a highlighted floor nook next to its central corridor. Choose Empty, Settee, Fern, CRT terminal or Reading lamp and select **Save wing nook**. It appears in the current map and is still there when you revisit the wing or relaunch. It never changes walkability, permissions or project state. The passage hub is not editable.

The local world stores at most 256 occupied nooks across layout seeds. Changing the seed in Layout Studio switches to its own generated map and separate furnishings; switching back restores that seed's furnishings. The current walking position is not saved. Housing Undo and housing JSON import/export still apply only to the layout studio's four slots and chosen seed, not to individual furnishings in generated wings. Use Empty to clear a nook. No external data, model or services are needed.

## Checks

`node --test test/wings.test.mjs` verifies real SQLite persistence, seed/chunk/world isolation, server-side bounds, cleared slots, and the rendered UI path from atrium through a real gate to a saved prop and back. The renderer was tested with a DOM bridge; production Windows GPU performance, native keyboard layouts, and large-scale wing editing were not measured.
