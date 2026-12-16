# LIMINAL OS on macOS (Electron edition)

This is the existing Electron edition packaged for Mac while the Godot port is developed separately. Apple Silicon (arm64) and Intel (x64) use separate native archives. These are developer builds with ad-hoc signatures, not notarized Apple Developer ID releases. A downloaded archive may be blocked by Gatekeeper. Do not disable macOS security controls. A local build from verified source is the fallback.

## Build from source

1. On the target Mac, install Node.js 24 for its architecture and Apple's command-line developer tools if `lipo` is unavailable.
2. From this repository, run `npm ci`, `node node_modules/electron/install.js`, then `node scripts/package-macos.js`.
3. Open `LIMINAL OS.app` in the versioned folder under `release`. From a terminal use `open "/path/to/LIMINAL OS.app"` or run `npm start` from the checkout. An optional CLI model provider must already be signed in and visible on the launched process's PATH. If Finder cannot find the provider, start Electron from the terminal where the CLI works.
4. Archives and their SHA-256 files appear beside the app. From that folder use `shasum -a 256 -c *.sha256` before unpacking a CI artifact. A hash confirms the bytes match, not the publisher's identity.

No account or model is required for the offline sample. App state uses Electron's user-data directory, normally under `~/Library/Application Support`. To test in a separate profile, set `LIMINAL_2D_PROFILE` in the terminal running the app.

## Verification

The macOS workflow checks the native architecture, runs the tests and offline rehearsal, validates the extracted bundle's signature, and drives the archived build through the actual Electron window using a disposable profile. Like other visual acceptance checks, the Save As response in this test is stubbed; it is not a native Finder Save dialog test. Native Apple Silicon and Intel CI outcomes and manual Gatekeeper behavior must be verified separately before describing this as release-ready.
