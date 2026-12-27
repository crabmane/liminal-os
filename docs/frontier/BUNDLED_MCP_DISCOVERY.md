# NF-015 · Bundled MCP connector capability discovery (Electron source slice)

Open **Automation Plant** from Station Finder, Command Mode or the Industrial
District, then choose **Discover bundled MCP connector capabilities**. The
section is available even with an empty agent/project roster. No connector is
opened automatically. It is an inventory of **declared** tools, not a live
connection, available credentials, measured storage or granted permission.

The native current-world action has one exact world argument and runs only
the existing bundled in-process JSON-RPC session handlers' `initialize`,
`notifications/initialized` and `tools/list` methods. The receipt session has
no connected database, and the census, operations and usage session callbacks
always refuse any data read. No `tools/call`, child process, listener, external
endpoint, provider/model, credential discovery, file or database read/write
is performed by discovery. There is no generic RPC surface or new authority;
the independent existing scoped receipt and resource tests require their own
separate approvals and are not called here.

The protocol responses must match the known version and server identity for
each of the four actual bundled sessions, exact JSON-RPC envelope, bounded
dense tool array, exact tool names and fixed empty-object or receipt-ID input
schema. Unexpected fields, names, schemas, proxy/accessor-backed native
objects, nonplain records or malformed results fail the whole catalogue;
descriptions are checked but never projected to the renderer. Only five
fixed tool names, their input kinds, server IDs/versions and protocol/declared
transport are shown, plus the native caller world. Renderer checks the exact
projected shape before displaying, and removes prior results on re-open,
Stop/Resume or accepted world change. No arbitrary server name, input,
URL, invocation, account, access token or permission controls are added.

The operation definitions are production protocol data, not hardcoded mock
connector successes. The protocol handlers are not connected to storage,
and the declared permissions are explained as separate scope prerequisites,
not observed authorization. A future descriptor change must be reviewed
before the inventory accepts it; unexpected operations are not auto-enabled.

Source tests use actual production handler initialization/discovery, reject
malformed responses and incompatible schemas with zero native getter/proxy
trap invocations, and exercise the real mounted Automation Plant, empty roster,
native main-frame/current-world gate, explicit click only, malformed or foreign
responses and stale same-route/Stop/Resume/world transitions. A real disposable
Harness confirms no database change during discovery. Native platform
install, real provider or external MCP connectivity, arbitrary API connectors,
cross-edition support, access grant management and performance are unverified.
This supports only the bounded NF-015-1 discovery operation; no broader
connector framework criterion or live connection is claimed.

## Frozen source validation

Source `61a6dc1e4dba2e14d329329fda1304c7762053f3` (tree
`d83696f131b9da43e6e171d81d4b9fbba19944a9`): 75/75 focused regression
source tests passed; independent exact-source review passed 69/69 checks,
including no filesystem, database, network or process activity and denied
tool calls. The full source suite ran 1,486 tests: 1,440 passed, 27 opt-in
skips and 19 unchanged restricted-host Discord AF_UNIX `listen EPERM`
failures. Offline CORE exited 0. This is a narrowly verified discovery
criterion (NF-015-1), not actual connected MCP transport, tool permission,
provider invocation, native packaging or release verification.
