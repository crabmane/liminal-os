# City M12 — independent Godot 2D native package rehearsal

Evidence applies to source commit `db301f117ef58b1b9ef5c32ac5a006b0c2d3b04c`, tree `2aa9f4371a1a271eba0fd4d94ef2d29861074951`. It does not automatically certify later source revisions or a public release.

## Inputs and method

- Official Godot editor: `4.8.stable.official.6b1d9928d`; pinned ZIP SHA-512 `3b56f9fe8f0ea24c9af9ed820d6f7897664aef4aa0fba5fa8cfc2ed6022782bba1a7a1ca69b940e680b0e942b3e154c651db1609c9eb9c96f31f2fad8352193b`.
- Official export templates: pinned archive SHA-512 `1a9f118018565249d83751c9278940b08c1c00bf5c02951a55741a122cefed497fe7178832ec3818b3887f7adab03b0e4f07b0526080325292d2a08679f7e307`. Both official archives were verified against the repository's workflow pins by the sibling package-validation run.
- Two independent clean source trees from `git archive HEAD editions/godot`, imported with the exact editor, exported using the checked-in presets and packed using the repository's `pack_godot_preview.py` (including pinned notices). This is repetition on one Linux x64 build host, not another machine.
- Linux x64 archive extracted in an unrelated temporary directory, with exact executable retained, ZIP CRC checked, release notice verification performed, member permissions verified/restored, no links. Files: `LiminalOS.x86_64` (78,771,376 bytes), Godot COPYRIGHT, Godot LICENSE and LIMINAL LICENSE.

## Actual Linux x64 execution

`python editions/godot/tests/packaged_start_smoke.py <unrelated-extraction>/LiminalOS.x86_64` completed with exit 0 and `GODOT_PACKAGED_START_OK`.

- Restart and recovery path exercised with disposable profile; injected nearby `.godot/extension_list.cfg`, `default_bus_layout.tres`, `override.cfg`, `planted.gd`, `planted.gdextension` were ignored.
- POOLNET records remained while open; underway saved rail ride settled once, 0.8 seconds after due, with native process up 11.0 seconds before due.
- No paid or external inference.

The embedded PCK in the exact ELF was extracted from its Godot pack footer (2,943,388 bytes, SHA-256 `4a9786b1d54023900b7c766d22f9b9b650f64aacd24c6270cdfa8c54ec915b9f`). The pinned editor mounted that actual embedded pack with `--headless --main-pack <extracted-embedded.pck> --script <source>/tests/city_directory_smoke.gd`, disposable profile; exit 0, `GODOT_2D_CITY_DIRECTORY_OK`. The export log includes `res://data/city-layout.json`. This separately proves the packaged resources can run the City Directory rehearsal; it is not native graphical execution (shipping templates do not support arbitrary script invocation).

## Archive agreement

| Platform | SHA-256 | Bytes | Validation |
|---|---|---:|---|
| Linux x64 | `27f0fbdfaca2434a32e9d333c9220beac8365503a11fb0a89d911d62f7037a58` | 32,106,671 | Two byte-identical complete ZIPs; actual native headless startup/restart; embedded City Directory rehearsal |

| Linux ARM64 | `704c55a0918c1a8723d174835f673c57d3dfc86360ad399f9c11783b638e5b63` | 30,161,311 | Two byte-identical complete ZIPs; export only |
| Windows x64 | `dbb6fe816e410e7e4e3d07dd31c0457f6928767cd2f57bcb2a7776a32b0d6b55` | 39,199,334 | Two byte-identical complete ZIPs; export only |
| macOS universal | `7d0fe69263dd0212b384257c5c3155fcab382a389574045b78b0c095bb93c97e` | 60,351,208 | Two byte-identical complete ZIPs; extraction fidelity; export only |

All four complete archives agreed byte for byte between both runs (`cmp` exit 0). The pinned manifest SHA-256 was `03306f71c4efccbca244466e7ab4a05e8c5d52aeefeaf9cd08efaccaa8bf543d`; repository `verify_godot_release.py` passed exact archive-set SHA-256 and notices checks. Local manifest digest is not publisher authentication.

The macOS archive was separately extracted on Linux; the checked-in extraction comparator returned `MACOS_EXTRACT_OK {"directories": 0, "files": 10, "files that can be run": 1, "links": 0}`. Its executable identifies as a universal Mach-O with arm64 and x86_64 slices. Linux ARM64 identifies as an AArch64 ELF; Windows identifies as a GUI x86-64 PE32+ executable. These are archive inspection, not device launch or code-signing evidence.

Native interactive desktop/rendering, Windows/macOS/ARM64 runtime tests, physical Raspberry Pi, Developer ID signing, notarization, Gatekeeper, hands-on installs, and publication are not established by this run. No archive has been uploaded or published.
