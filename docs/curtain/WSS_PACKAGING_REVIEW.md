# Future bounded WebSocket transport and packaging review

Reviewed 2026-12-25; research only. No dependency installed, no package or
lockfile change, no WSS transport or live account access. Keep the current
stable release on its existing zero app-runtime-dependency packaging.

## Existing release layout

`package.json` has Electron, Linkedom and Playwright development
dependencies, not app runtime dependencies. `npm ls ws --all` on the
locked installed tree found no ws package. Node 24's standard WebSocket
receives complete messages, without the required configurable bound
before whole-message allocation, so do not use it as a shortcut.

- `scripts/package-win.js` and `scripts/package-linux.js` copy the exact
  Electron distribution and application source directories
  `core,desktop,harness,plugins,ui` using a fixed extension allowlist,
  then write a minimal staged app package.json. They do not stage
  `node_modules` into the app. Windows/Linux file manifests explicitly
  enumerate the release contents and verify the staged result.
- `scripts/package-macos.js` similarly copies source only into the
  staged bundle's Resources/app, writes a minimal package.json, copies
  upstream and app license notices, signs, normalizes the archive,
  extracts it, verifies the signature, architecture and notice checksums.
  It does not stage app runtime modules either.
- A new npm dependency alone would therefore resolve in development but
  fail on a clean portable install (or resolve an unintended host copy).
  Do not add a dependency until packaging and clean-machine verification
  are updated together. Never copy an unrestricted node_modules tree.
- Existing `scripts/release-audit.js` deliberately requires a completely
  zero-vulnerability full online npm audit, including dev, optional and
  peer dependencies. Keep this gate unchanged.

## Candidate for separate evaluation

Recommend evaluating exact **ws 8.23.4** (the
[upstream latest release](https://github.com/websockets/ws/releases/tag/8.23.4)
at review time), after rechecking upstream advisories and the registry
integrity at implementation time. This is a candidate, not a verified
dependency in this project. Its [tagged package manifest](https://raw.githubusercontent.com/websockets/ws/8.23.4/package.json)
declares MIT, Node >=10, no required runtime dependency and optional
native peers. Its [tagged MIT license](https://raw.githubusercontent.com/websockets/ws/8.23.4/LICENSE)
requires preserving its notices.

The [tagged client options](https://raw.githubusercontent.com/websockets/ws/8.23.4/doc/ws.md)
support limits for message size, buffered chunks, fragments and automatic
Pongs, plus handshake/close timeout, UTF-8 checking and compression/redirect
controls. The [tagged receiver implementation](https://raw.githubusercontent.com/websockets/ws/8.23.4/lib/receiver.js)
checks total announced payload against maxPayload in its length-handling
path before consuming the data body. This is useful application-message
bounding, not a claim that all TLS/OS buffering is eliminated.

Security matters: the Dec 18, 2026 release fixed high-severity
[decompression](https://github.com/websockets/ws/security/advisories/GHSA-8862-65x6-997w)
and [parser performance](https://github.com/websockets/ws/security/advisories/GHSA-25qv-j4h4-x525)
availability flaws; both advisories list 8.23.4 as the patched 8.x release.
The earlier [automatic Pong buffering](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)
issue was patched in 8.23.0. Additional
[maintainer advisories](https://github.com/websockets/ws/security/advisories)
include retained-buffer, fragment, parser, disclosure and HTTP header
risks. Do not conclude that a version is forever vulnerability-free.

## Future acceptance gate, not implementation

1. Recheck exact release, integrity hash, MIT notices, advisories and
   complete dependency/optional-peer tree, then install in an isolated
   approved branch with exact lock pin and no optional native peers or
   install scripts. Ensure Node built-in UTF-8 checks remain enabled;
   do not introduce a native build requirement.
2. Add explicit privileged-side transport with only validated official
   Twitch WSS endpoints, TLS certificate/hostname verification and no
   redirects or proxies. Disable per-message compression; start client
   caps at maxPayload 64 KiB, maxFragments 64, maxBufferedChunks 128 and
   maxPendingAutoPongs 4 (limits need measured native/fixture validation).
   Use short handshake/close deadlines, protocol auto Pong within cap,
   no outgoing application messages, bound global sessions and
   generation-sealed callbacks; stop on flood/malformed/close. No public
   socket listener or renderer access. No token in the socket URL/log.
3. In each custom package assembler stage only the allowlisted pinned
   ws package files needed for CommonJS/ESM, its own package.json and MIT
   LICENSE under the app's controlled node_modules/ws, with explicit
   version/integrity validation and rejection of unexpected files or
   symlinks. Record notices in THIRD_PARTY_LICENSES.md and manifest
   every staged file; include before macOS signing and check notices and
   archive equality after extraction. Do not copy optional native peers,
   dev dependencies, arbitrary scripts or user workspace data.
4. Add packaging regression proving missing/wrong-version/extra/link
   dependency refusals, expected notice inclusion and clean extract
   module resolution from the package, not repository or host modules.
   Test real bounded local loopback TLS in disposable fixtures on each
   supported native architecture, including binary refusal, fragmented
   payload beyond cap, excessive chunks/fragments/Ping queue, compression
   and redirects refused, failed TLS/hostname, cleanup/handoff/timeout
   and actual memory/CPU measurements. Keep existing Electron and Godot
   exact-head package/rehearsal checks and full dependency audit.
5. Only after source/package/security review, separately authorize a
   real Twitch developer app and user token flow and validate an actual
   user-selected channel. Keep all credentials in the trusted local
   owner process, no automatic social actions, no chat/agent tool
   escalation. Real connection/identity and native performance remain
   unverified until observed.

The candidate's options and upstream source were read but not installed
or executed. No release files or package scripts were changed.
