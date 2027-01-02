# Why this setup

One native window made with **egui/eframe**, with **wgpu** for the 3D view inside that same window and a small pixel painter of our own for the 2D view. Data stays in **SQLite** through rusqlite. Checked against the crates' current documentation on 2026-12-30.

| Need | Chosen | Why | Rejected |
| --- | --- | --- | --- |
| Forty-odd tool panels | egui 0.38 | plain Rust, runs on all five systems, screen reader support through AccessKit | Tauri keeps the JavaScript interface, so it would be a wrapper; Bevy and Godot are game engines and the app is mostly panels |
| 3D mall and city | wgpu 30, through eframe | Vulkan, Metal and Direct3D 12 from one source; the original's look is instanced flat solids, so it moves over directly | a second window or engine, which would split the app |
| 2D mall | our own painter on the processor | the original paints pixels, and a painter without a graphics card can be tested exactly | drawing it with egui shapes, which blurs the pixels |
| Saved data | rusqlite 0.44 with SQLite built in | reads and writes the same files as the desktop edition | a new format, which would need a conversion of every profile |
| JSON | serde_json with key order kept | saved text and hashes must match byte for byte | |
| Model connections | loopback HTTP written on the standard library | one local service, no key; keys for other providers come only from environment variables | an async runtime for one request at a time |
| Plugins, later | wasmi | runs the existing WebAssembly tools with nothing granted | running plugins as programs |

`editions/rust/deny.toml` lists the licences allowed. `cargo deny check` found no known security problem and no other licence on 2026-12-30.

What has been seen running: the window, both mall views and the walking view on Ubuntu 24.04 (x64) with a software Vulkan driver. The build and the tests on Windows, macOS and ARM Linux are run by the "Rust migration core" checks. No speed has been measured on real graphics hardware yet.

## Added for sealed files and model connections

- `aes-gcm` and `scrypt` (RustCrypto, MIT or Apache-2.0): sealed receipts, the vault and sealed backups. Files written by either edition open in the other; samples of both are in `editions/rust/cases/samples`.
- `icu_normalizer` (Unicode-3.0): passphrases are brought to one Unicode form as the original does, so the same words open the same file however they were typed. The app already carried it for reading web addresses.
- `rustls` with `rustls-platform-verifier` (Apache-2.0, ISC or MIT): https to an OpenAI-compatible endpoint, trusting the certificates of the operating system. `aws-lc-rs` comes in with it. Loopback http is plain `std::net`. No test contacts a real model: both editions are compared against the same stand-in server on this computer.
