# Local embedding review seam (not yet exposed to users)

Source-only dependency for an opt-in semantic search. This is not connected to
the renderer, agent runner, Memory Archive search, scheduler, IPC or database.
No live inference or daemon access was used in development. A future trusted
main-process caller must obtain the exact selected query and bounded snippets
from the already-open Harness, enforce colony or exact project authorization
(including current revision checks, reserved, foreign, retired and other
ineligible records), and supply a fresh synchronous canonical snapshot on each
check. The generation ID must change on every world/scope/selection lifecycle
transition, including back-and-forth transitions. Never give a renderer the
ability to supply this snapshot callback or manufacture the reviewed approval.
The caller must present the complete immutable preview, including all input
strings and destination, in native owner consent before invoking the one-use
fingerprint approval. Every invocation consumes the review, even a denial or
wrong fingerprint; a further attempt needs a new review. Approval does not
authorize additional requests.

The only destination is the loopback address 127.0.0.1:11434 via direct Node HTTP
(no redirects/proxy, authentication, cloud/remote tags or download/start/model
management). The approved sequence reads installed metadata at /api/tags,
checks exact canonical local GGUF tag and configured digest, makes a single
POST /api/embed, then rechecks installed metadata and current records. The
daemon itself is not authenticated: it could relay, record or substitute texts
and model metadata. The preview explicitly discloses this, and an owner should
verify their daemon before using any sensitive information. Local tag/digest
checks are not proof of network isolation or model identity. Known credential
patterns are rejected, not a comprehensive data loss prevention system.

The request supplies the exact reviewed query followed by at most eight
reviewed snippets (max 512/2,000 UTF-8 bytes respectively, total JSON <=20,000
bytes), explicit dimensions 1..2,048, truncation disabled and zero keep-alive.
It ranks only returned vectors from the same exact tag, one vector per input,
finite coordinates and the requested common dimension, normalized within a
small tolerance, nonzero. Actual cosine similarity is computed and sorted
deterministically. Results contain only selected IDs, titles, version,
fingerprint, source and score. Scores are local model estimates, not factual
relevance or truth. Input-token usage is reported only if present; no invented
cost or output tokens. No vectors are persisted or returned.

Bounds: 512 KiB response, at most 2,048 nonempty chunks, matching declared
Content-Length when supplied, strict UTF-8 JSON with duplicate/escaped-key and
depth rejection, intrinsic typed-array fragment lengths (no shadowed view
properties), explicit approved timeout
(up to 60s), abort handling and independent monotonic clocks. Revalidation
before dispatch and after each operation checks snapshot equivalence. No retry,
fallback, model pull, tools or task actions. Cancellation cannot guarantee that
a daemon already processing approved content stops.

Official documentation checked 25 Dec 2026:
- https://docs.ollama.com/api/embed — batch input, explicit dimensions,
  truncation and keep-alive options, response/vector/usage schema.
- https://docs.ollama.com/capabilities/embeddings — normalized vectors and cosine
  similarity.
- https://docs.ollama.com/quickstart — local versus cloud models.
- https://docs.ollama.com/api/tags — installed model metadata.

Synthetic Node request tests exercise actual request serialization and cosine
ranking, refused approval/replay, cloud/metadata/scope/version changes,
malformed vectors and responses, timeout, cancellation and late cleanup. No
real HTTP request, installed model, native UI consent, local inference quality
or packaged application was tested. Future integration must test actual scoped
SQLite selection/revalidation and native consent before enabling this seam.
