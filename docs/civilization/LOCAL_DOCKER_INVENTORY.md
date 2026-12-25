# Local Docker inventory (standalone native core)

A pending infrastructure feature, not a live daemon connection or a UI
integration. The trusted main process may call
`prepareDockerInventory({scope},{currentScope})`; it returns a frozen
review, exact fingerprint and one-use run function. The owner must review
the exact local read and separately approve it
(`{approved:true,approvedLocalDocker:true,fingerprint}`, with an AbortSignal).
Scope must still match organization, world, runtime instance and owner
before preflight, connection, each response fragment and final projection.
An invalid/denied attempt consumes the ticket. Review expires after
60 seconds. Preparation does not detect, start, contact or inspect Docker.

Linux only: fixed `/var/run/docker.sock`, fixed GET
`/containers/json?all=1`, one connection, no retries or redirects.
The canonical parent must be exactly `/run` or `/var/run` (the normal
`/var/run` symlink is allowed); the final component cannot be a symlink,
file, FIFO or device. Preflight compares the real socket and inode
before and after canonical resolution. This is not an atomic inode-bound
connect and does not protect against a hostile host/root or privileged
daemon replacement. The owner must already trust the host and Docker.
Access to Docker's control socket is powerful; this module sends only
one read request but does not turn the OS-level socket into a sandbox.
Never grant new access, change permissions, install Docker, run as
root, mount the daemon socket in a container, or enable a TCP listener
just to use this feature. No Windows named pipe, macOS/Desktop socket,
rootless custom path, alternate context, DOCKER_HOST, or remote target
is supported here.

One aggregate snapshot of daemon-reported container state, not live
telemetry or network monitoring. IDs must be unique canonical 64-digit
hex values; accepted states are created, running, paused, restarting,
removing, exited and dead. Only counts and schema version are returned.
Names, commands, image strings, labels, environment, mounts, paths,
network metadata, raw body and daemon errors never reach the caller.
Unknown states, duplicate keys/IDs, malformed response, truncation or
overflow fail closed; never infer zero on a failed read. Over 256 rows,
1 MiB body, 4,096 nonempty fragments, 64 headers, 8 KiB header budget
or 32 nesting levels refused. Native monotonic three-second timeout
and explicit cancellation close the transport and discard late results.
HTTP state is validated at the native Node HTTP framing boundary; no
proxy/redirect, compression or upgrade. The byte and Content-Length checks
apply to the body delivered by Node's parser, not every raw byte on the
connection. A complete declared body can be delivered even when the peer
sends trailing bytes outside that frame (e.g. Content-Length 2 and
`[]junk` can produce an empty snapshot). The adapter does not claim
whole-wire completeness. It makes one fresh non-pooled request with
Connection: close and destroys the transport; no subsequent frame is
requested or projected. Uses daemon default API version without version probing or
negotiation; incompatible daemons simply fail closed.

Official references checked 2026-12-25:
- [List containers](https://docs.docker.com/reference/api/engine/version/v1.57/operations/ContainerList/)
  (read endpoint, all flag, reported states and list schema).
- [Docker Engine API v1.44](https://docs.docker.com/reference/api/engine/version/v1.44/)
  (default operation path versus explicitly versioned API).
- [Daemon access](https://docs.docker.com/engine/daemon/remote-access/)
  (local socket versus remote access).
- [Docker daemon security](https://docs.docker.com/engine/security/#docker-daemon-attack-surface)
  (control socket is a privileged capability).

Tests: `node --test test/docker-inventory.test.js`. Synthetic socket
metadata and HTTP fixtures do not read the actual Docker path.
Optional `LIMINAL_TEST_LOCAL_DOCKER_TCP=1` runs a native HTTP parser test
against a disposable IPv4 loopback fixture only. The test seam asserts
the fixed production socket request then substitutes the test server;
the production transport never uses TCP. Optional
`LIMINAL_TEST_LOCAL_DOCKER_SOCKET=1` runs a disposable Unix socket fixture.
In the current environment Unix-socket bind was refused with EPERM,
even with a narrowly scoped local-test escalation; the IPv4 fixture
passed. Actual daemon access and owner consent UI are unverified.
