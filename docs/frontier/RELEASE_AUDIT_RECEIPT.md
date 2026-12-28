# Security Bureau: exact public npm dependency audit receipt

The existing maintainer gate **npm run release:audit** is an explicit online
operation. Run it only after approving disclosure of this reviewed **public**
repository's dependency names and versions to the official npm registry
(https://registry.npmjs.org/). A Git commit alone does not prove a package
name is public; do not run this gate against private package metadata.
No npm audit registry request was performed during this source-only
implementation/test review.

The gate accepts no command-line arguments. It uses the existing project
package.json and package-lock.json, bounded canonical UTF-8 JSON, exact
physical regular-file reads with one link, SHA-256 and raw committed Git
blob comparisons. Local Git proof disables lazy promisor fetching and all Git transport
protocols, with optional index locks disabled. A missing local promised
object refuses without retrieving it. Neither source file is refreshed.
Both must exactly match the selected Git HEAD;
root dependency specifiers must be exact pinned versions, matching
top-level lock versions. Lock version 3 is required; only bounded
canonical public registry tarball rows, exact versions and SHA-512
integrity locators are admitted, no private registries, file/git/alias
sources, workspace trees or links. Unsupported future lock shapes
must be reviewed rather than treated as compliant. Integrity locators
are reviewed lock metadata, not a downloaded-package signature scan.

The existing npm audit subprocess runs against only those exact two
copied files in a newly created private temporary project with empty
explicit user and global npm configuration, separate home/cache/temp,
fixed official registry, strict TLS option, no forwarded ambient
credential/proxy/npm/Node configuration, no installed tree or user
project npmrc, no install/fix/lifecycle scripts or hidden dev omission.
The package-lock-only operation is a lock inventory audit, not an
installed/native artifact scan. The trusted standard bundled npm
installation must not have a custom built-in npmrc; unsupported
installation layouts or missing compatible local Git fail closed.
A fixed npm registry config is not a network sandbox or cryptographic
pin of the bundled npm/Git executables, TLS root store or registry.
The gate sends only the reviewed public dependency metadata through
npm's normal advisory mechanism when explicitly run; it may create
temporary cache/log data, removed on exit. No raw registry report,
private path or credentials are printed.

The existing strict zero-vulnerability threshold is unchanged. Any
finding, registry error, malformed/duplicate/escaped member, unknown
schema, timeout, coverage mismatch or interrupted process fails. For
npm's auditReportVersion 2, the package count excludes the virtual
root; category counts include the root and may overlap. Every prod,
dev, optional, peer, peerOptional and total count must match the
expected exact lock inventory classification. The gate verifies all
zero vulnerability severity counts and an empty findings object;
the registry's zero report is not a guarantee of absence of unknown
or unreported vulnerabilities.

Before producing a receipt it rechecks the original Git revision,
exact physical regular-file identities/bytes and temporary copies
and empty configuration. On clean success the traditional summary
line is followed by a single versioned JSON receipt
(liminal-npm-audit/1), including revision, package and lock SHA-256,
fixed registry, exact lock/reported dependency counts, zero reported
severity counts, npm/Node versions and local observation time. It is
stdout-only and unsigned: it is not durable storage, trusted time,
authenticated registry evidence, whole-revision cleanliness proof,
same-user race protection or release approval. An interrupted gate
does not yield a completed receipt. No automatic fixes, dependency
updates, paid services or other network operation are added.

Source verification uses disposable local Git repositories, real
physical lockfile reads, the actual fixed npm wire intercepted by a
synthetic runner (no registry transmission) and genuine installed npm
11.21.3 local Arborist virtual inventory parsing without calling audit,
reify or install. Current reviewed lock has 30 non-root packages,
npm category counts prod2/dev29/optional1/peer0/peerOptional0/total30.
Tests exercise exact fields, no credentials/config forwarding,
unknown/finding/malformed/timeout/coverage refusal, source and copy
changes, committed identity, missing partial-clone objects, unchanged
index after a same-byte timestamp change, and cleanup. Proxy or
shared-backed response buffers fail closed without reading traps. Actual fresh official
registry audit, native artifact checks and broader cross-platform
toolchain validation remain explicitly unverified until authorized.

NF-046-1 is not credited from these synthetic transport tests alone.
The existing offline portable release:check gate remains separate.

## Failed audit classification

The approval-scoped run at the earlier reviewed commit exited 1 and emitted no
receipt. Its deliberately generic failure could not distinguish findings from
registry, timeout or other execution failures. It was not repeated. No
vulnerability counts were established and NF-046-1 remains uncredited.

This source-only follow-up recognizes a bounded canonical npm v2 advisory
report when the process status matches the reported severity threshold,
dependency categories match the committed lock, every affected node is in
that lock under the corresponding package name, and per-record severity
counts exactly reconcile. Unknown shapes, including unsupported future
report fields, remain generic failures. Only after the same final source,
copy, configuration and tool checks can it issue a sanitized **failed-gate**
receipt with status `reported-vulnerabilities` on stderr and exit 1.
No finding text, package names, advisory URLs or raw stdout/stderr are emitted.
Zero-report success behavior is unchanged; even info-only findings fail
the release gate. This is local unsigned evidence of a report, not independent
proof of registry completeness or advisory accuracy; synthetic tests alone
cannot establish live findings. No new live audit was performed.
