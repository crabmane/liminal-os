# Project Infinity: integrations that were looked at

Read on 2026-12-29 from the official documents linked here. Rules that decide: no package ships with the app; a program the owner already runs is reached on this computer, by a local address, a socket or a fixed command; keys come only from environment variables; every integration has its own switch and starts off; tests use a stand-in server. "Not checked" means the point was not read that day and must be before it is built.

## Use

| What | How | Hold |
| --- | --- | --- |
| [Ollama embeddings](https://docs.ollama.com/api/embed) | `POST /api/embed` on 127.0.0.1:11434, `truncate: false`, a dozen texts a call | Keep the model's digest beside each vector: two models' vectors cannot be compared |
| Search by meaning in plain JavaScript | Unit vectors as blobs in the world's own database, an exact scan, mixed with the keyword ranking | The memory's access rules run before the scan; a vector goes when its memory goes |
| SQLite FTS5 | Built into the Node and Electron the app uses (tried on Linux: Node 24.24.0, Electron 45.6.1) | Words are quoted, so text cannot become query syntax |
| [Model Context Protocol](https://modelcontextprotocol.io/specification/latest) | stdio first, HTTP on this computer second. Newest revision found: 2026-07-28; the app's receipt server speaks 2025-11-25 | A server is a program with the owner's rights: fixed command, clean environment, results are data, every write still asks |
| Backups with a passphrase | `node:crypto`: scrypt for the key, AES-256-GCM, the whole header authenticated | Nothing is written until the seal holds; a lost passphrase is a lost backup, and the page says so |
| [CycloneDX](https://cyclonedx.org/docs/1.7/json/) bill of materials | A script reads the lockfile and writes the file | Lists build tools apart from what ships |
| Plugin signatures | Ed25519 in `node:crypto` over the manifest and every file's hash | A signature says who, not that it is safe; a changed key is refused |
| Temperatures on Linux | The kernel's hwmon and thermal files | A machine without sensors says "not reported" |
| Heat on Windows and macOS | Electron's `powerMonitor` | It gives a state, not degrees; degrees need administrator rights, so none are shown |

## Use when the owner switches it on

| What | How | Hold |
| --- | --- | --- |
| [llama.cpp server](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) | Chat works today; add `/health`, `/props`, `/slots`, `/v1/embeddings` | Ask for `--host 127.0.0.1`, `--alias` and a key; never its own tool or agent flags |
| [LM Studio](https://lmstudio.ai/docs/developer/openai-compat) | `127.0.0.1:1234/v1` through the existing adapter | A named preset, no new code path |
| [Google Gemini](https://ai.google.dev/gemini-api/docs/openai) | Its OpenAI-compatible address, key in `GEMINI_API_KEY` | Tool calls stay off until tried with a real key (needs the owner's account) |
| [whisper.cpp server](https://github.com/ggml-org/whisper.cpp/blob/master/examples/server/README.md) | `POST /inference` with a WAV the app recorded | Microphone asked each time; the words are shown first and are never an approval |
| [Piper speech](https://github.com/OHF-Voice/piper1-gpl) | `POST /synthesize` | GPL-3.0: a program the owner installs, never bundled. Its home asks for maintainers |
| [Tesseract](https://github.com/tesseract-ocr/tesseract) | Fixed command on a picture the owner chose | Copied to a private folder, a time limit, text is data |
| [Docker](https://docs.docker.com/reference/api/engine/version-history/) and [Podman](https://docs.podman.io/en/latest/markdown/podman-system-service.1.html) | The local socket; the version is asked first; list, stats, start, stop | The socket is as good as administrator: only those paths, reading first, each start or stop approved |
| [Prometheus](https://prometheus.io/docs/prometheus/latest/querying/api/) | Fixed queries on this computer | Never a query from a model |
| [Home Assistant](https://developers.home-assistant.io/docs/api/rest/) | `/api/states`, later one service call at a time | Token of a separate user; locks, alarms and doors stay out |
| [GitHub Actions](https://docs.github.com/en/rest/actions/workflow-runs) | Two reading addresses at api.github.com | Its own switch, a read-only token, no re-run |
| [Tailscale](https://tailscale.com/docs/reference/tailscale-cli) | `tailscale status --json` | Names and addresses stay in the main process and never reach a model |
| [Syncthing](https://docs.syncthing.net/dev/rest.html) | Status only; sync itself is finished files in a folder it already shares | Never the live databases |
| [bubblewrap](https://github.com/containers/bubblewrap) | Checks inside a private view of the disk, without network, on Linux | If the first try fails, the page says there is no sandbox; nothing falls back in silence |
| [OSV](https://google.github.io/osv.dev/post-v1-querybatch/) | One request with the lockfile's names and versions, on request | Offline it says "not checked" |

## Later

| What | Why not now |
| --- | --- |
| [Proxmox](https://pve.proxmox.com/wiki/Proxmox_VE_API), Home Assistant on another machine | They live on the home network. The app talks only to this computer until the owner decides otherwise; a tunnel to 127.0.0.1 works today |
| Kubernetes | A `kubectl` read can start another program from its own settings; docs not checked |
| WebDAV | A shared folder does the same without network code |
| [A2A agent cards](https://a2a-protocol.org/latest/specification/) | There is no outside agent to talk to, and serving a card means listening |
| Electron `safeStorage` | Provider keys may not be stored at all; it could one day remember a backup passphrase |

## Do not use

| What | Why |
| --- | --- |
| sqlite-vec | A native file for each system, to speed up a scan of at most 10,000 rows |
| `wg show all dump` | From memory it prints private keys and needs administrator rights; the app shows only whether a tunnel is up |
| node_exporter | It adds nothing to the files the app reads itself, and from memory it listens on every address |
| age | One more program to find and trust, for something Node already does |
