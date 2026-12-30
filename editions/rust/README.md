# LIMINAL OS, native edition (Rust)

One program for the desktop tools, the 2D mall and the 3D mall. This is a preview: [the parity list](../../docs/rust/PARITY.md) says what has been moved and what has not. The desktop and Godot editions stay as they are.

```sh
cd editions/rust
cargo run --release                                  # the window, with the untouched default station
cargo run --release -- --profile <profile folder>    # a copy of a saved profile
cargo run --release -- --profile <folder> --view 3d  # 2d, 3d, walk, colony, colony3d or city
cargo run --release -- --help                        # the read-only commands
```

On Linux the window needs a graphics driver with Vulkan (`mesa-vulkan-drivers` covers most machines).

**Your saved profile is only read.** The app copies it to a private temporary folder, opens the copy, and removes the copy when it closes. Nothing is ever written back. Close the desktop edition first, so the copy holds everything it saved.

Keys: arrows or W A S D move, + and - zoom, V changes the view, Q and E turn the 3D views, Enter looks at a doorway. Drag to move the map; in the 3D mall hold the right button and drag to turn it.

## How it is checked

```sh
node ../../scripts/rust-contract.mjs --check   # city names, districts, tools
node ../../scripts/rust-cases.mjs --check      # recorded answers of the original stores
node ../../scripts/rust-station.mjs --check    # recorded wings, routes, camera frames and sprites
node ../../scripts/rust-city.mjs --check       # recorded city blocks, rooms and transit
node ../../scripts/rust-colony-map.mjs --check # recorded colony map, flat and in 3D
node ../../scripts/rust-parity.mjs --check     # the parity list
cargo test --workspace --locked
cargo deny check                               # licences and known security problems of the crates
```

The recorded cases are made by running the original JavaScript, refusals included. The Rust tests replay the same steps and must give the same answers.

| Crate | What it holds |
| --- | --- |
| `crates/base` | files, SQLite, JavaScript-compatible text and JSON, clocks, ids, the replay used by tests |
| `crates/core` | the mall, its worlds, layout, buildings, crew, colony, the owner's room, and reading a copied profile |
| `crates/harness` | agents, projects, tasks, approvals, tools and their event log |
| `crates/city` | the Infinite City: blocks, buildings, rooms, transit, weather and saved layouts |
| `crates/colony` | the colony map, flat and in 3D |
| `crates/station` | the map: geometry, the 2D painter and the 3D solids, both made from one scene |
| `src` | the window, the renderer and the command line |
