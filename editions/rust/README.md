# LIMINAL OS, native edition (Rust)

One program for the desktop tools, the 2D mall and the 3D mall. This is a preview: [the parity list](../../docs/rust/PARITY.md) says what has been moved and what has not. The desktop and Godot editions stay as they are.

```sh
cd editions/rust
cargo run --release                                  # the window, in the native edition's own profile
cargo run --release -- --profile <profile folder>    # look at a copy of a saved profile
cargo run --release -- --profile <folder> --view 3d  # 2d, 3d, walk, colony, colony3d, city, railway, room, room3d, pc, rooms, atrium, court or flight
cargo run --release -- --help                        # the read-only commands
```

On Linux the window needs a graphics driver with Vulkan (`mesa-vulkan-drivers` covers most machines).

**The native edition has a profile of its own.** It is made on the first run in the folder for app data (`liminal-os-native/closing-shift`; Windows `%APPDATA%`, macOS `~/Library/Application Support`, Linux `$XDG_CONFIG_HOME` or `~/.config`). Set `LIMINAL_NATIVE_PROFILE` to use another folder. One window may own it at a time. The desktop edition's folder is refused, by path and by link.

**A saved desktop profile is only read.** The app copies it to a private temporary folder, opens the copy to look at, and removes the copy when it closes. Nothing is ever written back. Close the desktop edition first, so the copy holds everything it saved. "Bring this copy in" takes the copy into the native profile while that is still empty: approvals and running tasks are ended, not carried on, and the files of samples and agents stay behind.

The tools that work here are one file each in `src/panels`; the others say that they have not been moved. An agent made here runs the scripted demo (not AI) unless you choose a model on this computer for it in Command Mode. An agent that was brought in with a model on its route is answered by that model, after you resume the world. The Communications Center gives another program on this computer access to one world: that program starts this app with `mcp serve --dir <world folder>` and the secret in `LIMINAL_MCP_SECRET`, and it is served only from a profile this edition made. Live weather is off until you type a place on the Comfort page and allow it; the rounded place then goes to Open-Meteo about every 15 minutes while the window is open. Each connection leaves a line in `network-log.jsonl` in the profile: where to, why and how it ended, never what was said.

`--safe-mode` (or `LIMINAL_SAFE_MODE=1`) starts the window with every agent, check, plugin and scheduled backup held until the next start. The window asks for it by itself when two starts in a row ended within their first 15 seconds.

`--panel <id>` opens a tool, `--shot <file.png>` saves a picture of the window and closes it (in a profile that is removed again, unless a folder is named).

Keys: arrows or W A S D move, + and - zoom, V changes the view, Q and E turn the 3D views, Enter opens a doorway. Drag to move the map; in the 3D mall hold the right button and drag to turn it.

## How it is checked

```sh
node ../../scripts/rust-contract.mjs --check   # city names, districts, tools
node ../../scripts/rust-cases.mjs --check      # recorded answers of the original stores, with the Node version in .nvmrc, on Linux
node ../../scripts/rust-station.mjs --check    # recorded wings, routes, camera frames and sprites
node ../../scripts/rust-city.mjs --check       # recorded city blocks, rooms and transit
node ../../scripts/rust-colony-map.mjs --check # recorded colony map, flat and in 3D
node ../../scripts/rust-home.mjs --check       # recorded rooms of your own, and the PC's programs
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
| `crates/city` | the Infinite City: blocks, buildings, rooms, transit, weather, street folk, rides, recorded work and saved layouts |
| `crates/colony` | the colony map, flat and in 3D |
| `crates/station` | the map: geometry, the 2D painter and the 3D solids, both made from one scene |
| `src` | the window, the renderer and the command line |
