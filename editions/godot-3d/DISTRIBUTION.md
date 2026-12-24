# Reproducible 3D preview distribution candidate

The standalone 3D edition has its own versioned **preview** artifact contract, separate from the 2D ZIPs.

```sh
# In a clean source checkout, on Linux with Python 3.11+, the official Godot
# 4.8 stable editor and the pinned official export-templates .tpz.
python3 editions/godot-3d/package_distribution.py \
  --editor /path/to/godot --templates /path/to/Godot_v4.8-stable_export_templates.tpz \
  --platform linux-x64 --output /path/to/new-output-directory
```

Repeat with `windows-x64` and `macos-universal`, each with a separate new output directory. No downloads, publishing, installing, or overwriting are done by the builder. Obtain the official archive using the pinned workflow instructions; SHA-512 is validated before extraction. The builder requires the local official editor version, copies the source into two independent clean project folders and imports/exports each, then uses the existing 2D deterministic archive packers. A mismatch stops before producing a distribution. The generated report contains both matching hashes, byte count and `nativeValidated: false` by design. Archive CRC, member paths/types, executable modes, versioned Mac plist and target architecture are checked. The native Windows and macOS launches, macOS codesign and trust, interactive tests and independent-machine rebuild are separate gates. Keep the app and template licence notices in mind for public distribution; no release readiness or signing/notarization is inferred.

## Actual local build evidence (2026-12-24)

On Linux x64 with the existing official Godot 4.8 editor, the exact workflow-pinned SHA-512 template archive was downloaded and verified. All three preview platforms initially failed independent export comparison; inspection of actual fresh project packs found the difference in the compiled archive scene. Pinning the scene UID/node unique ID and generated runtime script UID files fixed the divergence. Two fresh imports/exports produced identical normalized ZIPs per target:

| Archive (v0.48.1) | Bytes | SHA-256 |
|---|---:|---|
| LIMINAL-OS-Godot-3D-0.48.1-linux-x64.zip | 30412191 | `59efae8eb270382f976e265e5fcec7f46b7b07206aefefdce046cfa1bba8d623` |
| LIMINAL-OS-Godot-3D-0.48.1-windows-x64.zip | 37560532 | `a79acb65e597c7ebcf85947e1961c6337c28164003bddd0a939c5e4b21d3dbfe` |
| LIMINAL-OS-Godot-3D-0.48.1-macos-universal.zip | 58655198 | `0d6141a94310bd9f20230fc33c261b750bdc8343b53fc90e03388ffd805d0c3c` |

All three actual archive CRC/architecture checks passed. Linux ZIP checked against SHA256SUMS, extracted, executable mode confirmed, and actual packaged executable launched twice headlessly in a fresh isolated profile without script errors or notebook writes. Windows PE x64 and Mac universal (x86_64 and ARM64) archive headers checked, **not launched on their native OS**. The Mac archive's version matches the project; no Developer ID/notarization or macOS-native codesign validation in this Linux run. Graphical and hands-on installation evidence remain open. No public release or release asset upload. The Update Center does not offer 3D assets until native validation and publication rules are reviewed.

`python3 -m unittest discover -s editions/godot-3d -p test_package_distribution.py -v` runs format/hostile metadata fixtures; fixtures are not genuine executables.
