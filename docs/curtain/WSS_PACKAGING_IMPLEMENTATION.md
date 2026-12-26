# Separate bounded WebSocket dependency/packaging candidate

This is a separate, unreleased packaging branch, not the existing stable PR.
No live WebSocket, Twitch account, OAuth, token, public release, model or
renderer integration is enabled. The optional chat feature remains off;
this branch stages its prospective exact runtime library reproducibly.

## Provenance and staging

On 2026-12-25, the official npm registry metadata for
`ws@8.23.4` returned MIT and this exact tarball:
`https://registry.npmjs.org/ws/-/ws-8.23.4.tgz`.
The official SHA-512 integrity string was:

```
sha512-fCvBW950sCPQdxt9hnxMvBNfEuoVX+yoX47AfFV1lrNkH2UVa51ek9M44MbNYqJ8yL6akB3JNdzSYGjeDv3DMw==
```

The exact dependency was installed with `--ignore-scripts --omit=optional
--omit=peer`. Only ws was added to the lock; `npm ls ws bufferutil
utf-8-validate --all` showed ws 8.23.4 only. The separately obtained official
npm pack tarball was independently hashed and matched that integrity.
Every one of its 19 regular files matched installed bytes. Their exact
sizes and SHA-256 hashes were preserved in `scripts/runtime-ws-pin.json`
(at the packaging commit; later moved unchanged into `src/core/runtime-ws-pin.json` for privileged runtime verification);
no upstream code was vendored in source. Upstream source, MIT notice and
recent security fixes are linked in [WSS review](WSS_PACKAGING_REVIEW.md).
The existing full registry `npm run release:audit` passed with zero
vulnerabilities (including development dependencies) at this checkpoint;
that is not a permanent guarantee.

The shared `scripts/runtime-dependencies.js` checks exact app dependency
declaration, root lock declaration, resolved official tarball, integrity,
license and the approved prod package. It reads only the exact 19-file
ws tree, rejecting missing, changed, unexpected directories/files, links
and nonregular content. It checks file identity and expected bytes,
then writes those verified buffers exclusively to staged
`resources/app/node_modules/ws` (macOS: Contents/Resources/app).
Only the precise app runtime and upstream MIT notice ship, no whole
node_modules copy, optional native peer, development module or user file.
The staged app manifest declares `ws:8.23.4`. Windows/Linux manifests
include all dependency files and the generated third-party notice;
macOS includes them before signing and verifies the dependency again
after extraction. Existing legacy no-runtime-dependency fixtures remain
supported, and other unreviewed prod dependencies still fail the release
license gate. Neither the vulnerability audit nor its failure thresholds
were weakened.

All packagers use the exact file pin verifier in addition to existing
overall checksums, and verify `require.resolve` to the extracted package
(not an ambient repository/host copy). The verifier does not execute
unverified code. `scripts/probe-wss-runtime.js` runs only after checking
the pinned package, prevents optional native peer loading, and exercises
the actual exported Receiver with one valid and one over-limit synthetic
frame (no socket or oversized body). Future native workflows invoke it
through the extracted bundled Electron in Run-As-Node mode. The macOS
trusted freshly-created extraction temp root is canonicalized to handle
legitimate /var aliases; untrusted aliased app/dependency paths still
refuse.

## Evidence

- 34/34 focused packaging, dependency, license, audit and archive tests
  passed. They include actual installed ws files in Windows PE and Linux
  ELF header fixtures, actual ZIP/tar extraction and fresh isolated Node
  module resolution + Receiver probe, Mac-shaped app staging and source
  ordering for signature/extracted probe, manifest recomputation tamper
  refusal, wrong dependency/lock, unsafe or missing files and directory
  alias regression. Windows/macOS actual native runs remain unverified.
- **Actual Linux x64 portable package evidence on source commit 86a4770**
  (before the Mac-only canonical temp fix): used the previously independently
  verified official Electron 45.6.1 Linux x64 distribution. The production
  packager produced and verified 253 files. Real archive:
  126,275,113 bytes, SHA-256
  `31156ebde57b1106e4281909b3f8306d2eceacb12d8c9c927724f2e693db4495`.
  Archive check reported no problems. Extracted with tar, reverified all
  253 files, and ran the actual bundled Electron in Node mode against its
  own extracted app. It reported
  `{"version":"8.23.4","validFrame":true,"oversizeRefused":true}`.
  This proves actual bundled Linux module resolution and one offline
  Receiver bound, not a live connection or GUI/physical-device test.
- Full online release audit: zero vulnerabilities, dev coverage included.
  Offline core rehearsal exited 0.

Do not publish these local disposable archives. Actual TLS/handshake,
socket fragmentation/backpressure/Pong bounds, native Windows/Mac/ARM,
accessibility, real account consent and live EventSub are separate
requirements. The existing stable branch and CI gate are untouched.

Final full local source suite: 729 tests, 709 passed, one intended skip,
19 unchanged Discord AF_UNIX socket permission failures (host EPERM).
Not a full green suite; native hosted gates have not run for this branch.
