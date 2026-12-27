# Worker machines (the Relay Tower)

A worker is another computer you own, such as a Raspberry Pi 5 or a second PC, that runs model calls for the agents of one colony. The colony keeps everything else: tasks, tools, files, approvals, memory and the budget. A worker only receives the conversation for one model turn, runs it on its own model and sends the reply back.

## What a worker can run

- **Ollama** on the worker itself (`127.0.0.1:11434` on that machine), with the models it has pulled.
- **Claude Code** signed in on the worker (its own `claude` command and subscription).
- **The scripted demo**, for checking the link without a model.

An OpenAI-compatible server is not offered on workers, because the colony would be asking another machine to call an address of its choosing. Run that one on the colony's own computer.

## Set one up

1. In the colony, open the **Relay Tower** (Command Mode, Station tools, or a Relay Tower building).
2. **Open the link.** "This computer only" (127.0.0.1) is for a worker on the same computer. To reach a Pi or another PC, pick this computer's network address; the app asks you to confirm in a system dialog first, and your firewall may ask too. The port defaults to 47820.
3. **Make a join code.** It works once and for 10 minutes. The panel shows the full command.
4. On the worker machine, run the command it shows:
   - a Linux or Pi portable folder: `./liminal-worker join LW1.…` then `./liminal-worker run`
   - a Windows portable folder: `liminal-worker.cmd join LW1.…` then `liminal-worker.cmd run`
   - a source checkout (Node 24): `npm run worker -- join LW1.…` then `npm run worker -- run`

   `--name NAME` names the worker; `--state DIR` keeps its key somewhere other than `~/.liminal-worker`. `status` shows what it offers and which colony it belongs to; `forget` deletes its key.
5. The worker appears in the Relay Tower as online, with what it offers. In Command Mode, set an agent's **runs on** to "Any worker" or to that worker. Its model calls now go there; the task log says which worker ran each turn.

The harness command line has the same steps: `workers listen [--host ADDR] [--port n]`, `workers enroll`, `workers list`, `workers jobs`, `workers revoke <name>`, `workers remove <name>`, `workers off`, and `agent add ... --on-worker any|NAME`.

## How it is kept safe

- **Encrypted and authenticated.** The link is TLS 1.2 with a pre-shared key per worker (ECDHE-PSK with ChaCha20-Poly1305). The key is derived from a secret file in the world folder that only you can read and is never stored in the database. A join code is a one-time key that expires after 10 minutes, is held only in memory and is never written to disk.
- **Not on the network by default.** The link is off until you open it, binds one address (never every interface), and asks you before it listens on anything but 127.0.0.1. Nothing administrative is reachable over it: a worker can only say hello, send heartbeats and return job results.
- **Workers run model calls only.** A worker never sees your files, never runs a tool and never answers an approval. If a model asks for a tool, the request comes back to the colony, which handles it exactly as it would for a local model.
- **Revoke at any time.** Revoking a worker cuts its connection and its key stops working at once. Stop All cancels running worker jobs.
- **Recovery.** Workers send a heartbeat every 5 seconds and count as gone after 15. A job on a worker that drops is sent again (to another worker if one fits), up to 3 tries. If the colony restarts, open worker jobs are marked abandoned and their tasks go back in the queue, as after any restart. A worker reconnects on its own when the colony comes back.

## Known limits

- Not yet run on a real Raspberry Pi; the Linux arm64 build passes CI, and the worker program is part of every portable package.
- One colony per worker. To move a worker to another colony, run `forget`, then `join` with that colony's code.
- The worker's identity name is sent before encryption starts (it is a random id, not a secret). The colony sees which models a worker offers.

### Worker lease and cancellation boundary (source candidate)

The worker accepts a job only on its current authenticated link after the
matching protocol welcome. Within one link, each lease ID is observed at most
once (including busy refusals); a repeated lease is ignored rather than
running the model again or sending a competing result. A fresh lease for an
already active job ID receives the normal retryable busy response until the
old local execution actually settles. The link retains at most 4,096 observed
lease IDs without silently forgetting old ones; on exhaustion it reconnects
instead of accepting another lease. The colony's existing retry limit remains.

Stopping, losing or replacing a link requests cancellation; a cancelled
execution keeps its local concurrency slot and lease identity until its actual provider promise
settles, even if that promise ignores the abort. A late old link cannot
cancel or report work on a new link, and its reply is discarded. Restarting
or reconnecting never bypasses the local concurrency limit. An active lease cannot be replayed with another job
ID after reconnect; no global historical replay ledger is implied. Discovery and
connection callbacks from a superseded start cannot attach another link.

This is a local concurrency/one-link replay safeguard, **not a durable
exactly-once execution or billing guarantee** across reconnects, worker
machines, process restarts or provider transports. A request already sent
may continue consuming resources; a fresh retry on another device may be
needed. A nonsettling provider can hold a slot and cause bounded busy
refusals rather than silently starting additional work. No protocol or
credential changes were introduced.

Linux source evidence on exact corrected `1b15460160e1949bb068113609db2c883ce733ea`
(tree `f359f4c8241a88092f57dae9f6b5bb206c36e6b4`, detached GitHub
`e97dc011be4bd3525df8571649763f342d645561`): 27/27 focused worker/private
worker tests passed, including six new fake-socket/deferred-executor tests
and the unchanged real localhost scripted TLS fixtures. Independent review
passed 32/32 worker-focused tests plus separate replay, stale-link,
settlement and bounded-evidence probes. The exact npm lockfile installed
with scripts disabled; pinned `ws` 8.23.4 was a real package directory (not
a symlink). CORE scripted offline rehearsal exited 0. Full Node suite:
1,681 tests, 1,631 passed, 31 skipped, 19 existing Discord Unix-domain socket
`listen EPERM` failures (both message and code counts 19). The full suite is
not green. No live model, remote worker device, native packaging or release
validation occurred; no branch or CI state was changed.

### Protocol-1 frame boundaries (source candidate)

The same frame reader handles both coordinator and worker directions,
including enrollment. It receives raw TLS bytes and validates strict
UTF-8 incrementally (split Unicode scalars are valid; malformed or truncated
ones are not). Each LF-delimited JSON line retains protocol 1's existing
4 Mi UTF-16 code-unit limit. Its additional raw limit is 12 MiB, the maximum
UTF-8 representation allowed by the old sender's unit ceiling, so legitimate
multibyte frames are not made incompatible. The sender checks both limits.
Raw LF is the delimiter; a JSON-escaped newline in text is not. A CR in legal
JSON whitespace counts toward the limits as before.

The reader checks byte length before retaining segments, validates in bounded
blocks, checks decoded units before copying more bytes, and parses only a
complete within-limit line. It never silently evicts framing data. A malformed
or oversized frame, callback failure or synchronous reentry is terminal for
that link; no following frame in the same or a later chunk is dispatched.
A callback that destroys or ends the link also stops further dispatch. The
bounds describe one retained line, not the size of a raw chunk already supplied
by TLS or the full process's memory. This is a shared transport framing change,
not a new JSON schema, duplicate-key validator, permission, or protocol version.
The existing authenticated TLS/PSK, enrollment and lease rules are unchanged.

Verified exact Linux source `9f8d270f5ec14dae623e03e2948a8ce67e4755fa`
(tree `ea2f21d538f35b5d03e19360760c4e50f34d4c6c`, parent
`11f8482b8e3337d29232ea9399c9d3f359c0fec9`; preserved detached as
`89e440f520776ce70ad76922452716262a399107`). Independent source review
approved after preservation and passed 35/35 framing, lease and actual
local scripted TLS/private-worker tests. Author 40/40 focused tests
including eight new frame-boundary groups plus worker capacity. Exact
and one-over byte/unit ceilings, complete and fragmented messages, old
multibyte sender compatibility, malformed UTF-8 and incomplete scalars at
LF, valid prefix followed by malformed/oversized suffix, sticky failure,
callback reentry and end/close were exercised. Actual local TLS enrollment,
scripted execution/requeue, cancellation, revocation and CLI remain covered.
Full Node suite: 1689 tests, 1639 passed, 31 skipped, 19 existing Discord
Unix-domain socket `listen EPERM` environment failures (both message and
code counts 19), no other failures. CORE offline rehearsal exit 0. The suite
is not green; no native package, actual model/provider, remote worker,
release or production-device evidence is claimed. No branch/ref/CI was
changed by this detached source candidate.

### Coordinator registration and exact current-link settlement (source candidate)

A worker's TLS identity proof is not a completed hello. Pending worker
hellos are bounded by the listener's socket ceiling and held in acceptance
order only until closure or successful attachment. A successfully attached
connection retires earlier pending hellos for that same worker identity;
newer still-incomplete attempts and other identities are unaffected. A
malformed hello or failed registration store cannot evict a healthy link or
requeue its jobs. The existing hello schema and protocol-1 wire messages
remain unchanged. Valid replacement still requeues the old jobs with fresh
leases and the existing retry limit.

After hello the coordinator acts only on the exact live link object; a job
result additionally must belong to the exact job reserved in that link's
running map and match its current lease and worker ID. Retired link job
references are cleared after normal requeue. This is connection ownership
and in-memory registration ordering, not a new worker permission, persistent
identity generation, claim of an exploitable stale-wire result, or durable
exactly-once billing/execution. An already authorized worker may still
intentionally reconnect using its current key.

Actual local TLS fixtures reproduce the prior delayed authenticated hello
replacement and malformed-hello eviction, and verify the corrected behavior,
including real SQLite registration failure, fresh valid replacement, current
retry, retired result/lease rejection and bounded bookkeeping. The direct
internal stale-result fixture checks defense in depth; the earlier wire
reproduction already showed destroyed old sockets and fresh lease IDs prevent
an actual stale-wire result from settling the new job. All model replies in
these tests are manually scripted, not live provider responses.

Verified exact local source `d54998114c9faa616b29a77060f7217897974668`
(tree `4bbc7c0218428ce9456faf9081d91d78a85cd754`, actual parent
`3e037eeca0363ff31ba0396f1d9b362fade1cd51`; preserved detached
`4eedf8acada648625827abbe220e2d3a4e5d4fb6` before independent review).
Independent source review subsequently approved; author and independent
44/44 focused worker tests pass. The independent adversarial local TLS
fixture additionally checked wrong protocol, an SQLite `RAISE(IGNORE)`
registration update returning zero changes without disturbing the healthy
record or job, and a pending authenticated socket whose worker was revoked
before hello. The earlier actual loopback repro found a delayed older
authenticated hello could replace a newer live worker and a malformed
hello could evict a healthy one before validation. The corrected source
prevents these demonstrated registration races. It also checks exact
current running job identity; actual old-socket and old-lease wire replies
were already ignored in the original source, so no stale-wire exploit is
claimed. Exact full Node 1,694 tests: 1,644 passed, 31 skipped, 19 existing
Discord Unix-domain-socket `listen EPERM` failures (both message and code
counts 19), no other failures; CORE offline rehearsal exit 0. The suite is
not green. Local TLS/scripted replies only, no live provider, remote device,
new permission, protocol change, native release or durable exactly-once
guarantee. No branch/ref or hosted CI changed in this detached candidate.
