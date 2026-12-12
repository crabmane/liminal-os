# Build status

## Pixel edition
- Original bitmap character, arcade machine, blossom, fern, and fountain spray sprites. Tiles, floor reflections, and prop silhouettes use a fixed grid. On movement, the map keeps its static scenery and redraws only the walking sprite and any changed signage.
- The pixel preview is exported from the app map. Navigable rooms and all Closing Shift evidence behavior are unchanged. Tests verify sprite palettes and grid alignment, route integrity, scene reuse, and persisted receipts.

## Visual polish: The Dreamworld
- Original in-app neon atrium with glass roof, rainy backdrop, fountain centerpiece, blossom trees, elevator and escalator scenery. Department signage reflects actual destinations; the receipt checklist is derived from check evidence.
- The five ecosystem modules appear only as a clearly marked roadmap. No source artwork, private chat or pretend product screenshot is shipped. Preview image is generated from the real map renderer.
- The project is self-contained with separate setup and runtime data.

## M1 slice: local 2D map and truthful evidence loop
- Separate Electron shell with sandboxed preload; renderer code has no Node access. A narrow API accepts sample IDs and enumerated actions, not file paths or commands. Native patch export uses an OS dialog and exclusive creation.
- Four hand-authored destinations: Atrium, Storefront, Arcade QA and Customer Service. Grid traversal prevents crossing solid props, with a direct accessible directory and deterministic depth order. The story clock is cosmetic.
- Storefronts are local sample folders. Reads are bounded UTF-8, limited to simple inline documentation links and whitelisted source types. This is not a general Markdown parser or a sandbox for hostile concurrent filesystem changes.
- QA reads original files and checks a separate in-memory draft. It returns a real Git patch for review and never applies it. Ambiguity returns a recorded question, bound to the sample's content hash; valid follow-up is idempotent. SQLite transactions commit audit entries and receipts together. No separate background scheduler.
- Tested: `npm test` on Linux with Node 24; 8 test cases and 12 directed map routes. Renderer interactions tested via a DOM bridge against real storage and core logic. `node src/core/rehearse.js` also passed. Electron startup and native Windows smoke remain open.
- Next: run native smoke from README; then introduce an explicitly elected local model and an isolated patch workspace, with a second fixture that varies names and an ambiguity test. No publication or live service configured.
