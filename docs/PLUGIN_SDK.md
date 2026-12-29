# LIMINAL OS plugin SDK 1.0.0

A plugin adds things to a Dream Colony: **agent tools** written in WebAssembly, **professions**, **workflow templates** and **colour themes**. Plugins are installed per world, from the catalog that ships with the app (`src/plugins/`) or from a folder the user picks. Nothing is downloaded.

Third-party plugins are untrusted. A plugin tool is WebAssembly with no imports, run in a separate process under Node's permission model, and every agent call to one waits for the user's approval. A plugin cannot reach files, the network, other programs, the renderer or the harness database.

## A plugin is one folder

- One flat folder: no subfolders, no links. At most 12 files, 512 KB each, 1 MB in all.
- File names are letters, digits, `.`, `_` and `-`, ending in `.json`, `.wasm`, `.wat`, `.md` or `.txt`. Catalog plugins carry no `.md` (the package leaves those out, which would change the fingerprint).
- `liminal-plugin.json` is the manifest and the only `.json` file. Every `.wasm` file must be a tool's module.
- The **fingerprint** is a SHA-256 over every file name and its bytes. Install takes the fingerprint the user reviewed and refuses a package whose files changed since. Installed files are checked again before each run and when a plugin is turned on; a changed file stops it.

## The manifest (`liminal-plugin/1`)

```json
{
  "schema": "liminal-plugin/1",
  "id": "text-tally",
  "version": "1.0.0",
  "name": "Text Tally",
  "description": "Counts the lines, words and bytes of a text or of one workspace file.",
  "author": "LIMINAL OS",
  "license": "MIT",
  "compat": { "sdk": 1, "app": ">=0.38.0" },
  "permissions": ["compute", "workspace:read"],
  "capabilities": ["tools"],
  "contributes": {
    "tools": [
      { "name": "tally", "description": "Count the lines, words and bytes of a text.", "module": "tally.wasm", "input": "text-or-file", "timeoutMs": 2000 }
    ]
  }
}
```

Unknown keys are refused everywhere. The rules:

| Field | Rule |
|---|---|
| `id` | 2–30 lowercase letters, digits and `-`, starting with a letter |
| `version` | `major.minor.patch`. A changed plugin needs a new version |
| `compat.sdk` | `1` |
| `compat.app` | A range like `>=0.38.0` or `>=0.38.0 <1.0.0` |
| `capabilities` | Exactly what `contributes` holds: `tools`, `professions`, `workflow-templates`, `themes`, `city-buildings` |
| `permissions` | Exactly what the contributions use (below). A data-only plugin has `[]` |

### Permissions

| Permission | Needed by | What the user is told |
|---|---|---|
| `compute` | any tool | Run its WebAssembly code when a call is approved: in a separate locked-down process, with no access to files, the network or other programs. |
| `workspace:read` | a tool with `"input": "text-or-file"` | Be handed one file of a project workspace that an agent names, when you approve that call. |

There is no network, file-write, command or secret permission.

### Contributions

- **tools** (at most 8): `name` (1–24 lowercase letters, digits and `_`), `description`, `module` (a `.wasm` file in the folder), `input` (`text`, or `text-or-file`), `timeoutMs` (100–10000, default 3000). Agents see the tool as `plugin__<plugin id>__<tool name>` with one argument: `input` (text) or `path` (a workspace file, `text-or-file` only).
- **professions** (at most 8): `name` (2–40 letters, spaces, hyphens; not a built-in profession, and not one another enabled plugin adds), `focus` (up to 60 characters), optional `instructions` (up to 1000 characters) and optional `avatar` (the avatar fields of the Command Mode editor). Instructions go into the agent's system prompt, labelled as coming from the plugin and below the rules, which they cannot change.
- **workflowTemplates** (at most 8): `id`, `name`, `description`, `steps` (at most 12; only `agent`, `approval`, `condition` and `archive` steps, never naming an agent), optional `schedule` and `trigger`, as in the Automation Plant. `{{input}}` in a goal is replaced by the run's input. The user picks the agent when making a workflow from it.
- **themes** (at most 8): `id`, `name`, `colors` with all of `bg`, `panel`, `panel2`, `fg`, `muted`, `edge`, `accent`, `cyan`, `green` as `#rrggbb`. Text must reach 4.5:1 contrast (`fg` on `bg` and `panel`, `muted` on `panel`).
- **cityBuildings** (at most 8): a building type for the Infinite City. `id`, `name` (up to 60 characters), `style` (one of the city's building styles, such as `brutalist`, `glass`, `warehouse`, `shop`), `floors` (1–60), `about` (one line, up to 200 characters) and optional `opens: { "panel": "<id>" }` naming one of the app's own panels. The type appears in the city as `plugin.<plugin id>.<id>` while the plugin is switched on. It is data only: it needs no permission, brings no screen and no code, and a building of a switched-off plugin stays in a saved city and says why it opens nothing. See [docs/city/BUILDING_API.md](city/BUILDING_API.md).

## Tool ABI 1

A tool module is WebAssembly 1.0 with:

- **no imports**;
- exactly one memory, exported as `memory`, with a maximum of at most 256 pages (16 MB);
- these exported functions:
  - `alloc(len: i32) -> i32`: where the host writes `len` bytes of input (UTF-8). Return 0 if it cannot.
  - `run(ptr: i32, len: i32) -> i32`: do the work; return 0 on success.
  - `out_ptr() -> i32`, `out_len() -> i32`: the UTF-8 result, at most 1 MB.

The input is at most 256 KB. The host gives the module no clock, no randomness and no way out; it runs one call per process and the process is killed at the tool's time limit, or when the user presses Stop All. At most 2 plugin tools run at once in a world. A run's result is handed to the agent labelled as third-party data.

`src/plugins/text-tally/tally.wat` is a complete example. `scripts/build-wasm.js` turns `.wat` files into `.wasm` with [wabt](https://github.com/WebAssembly/wabt) (`WABT_PATH=<wabt module> node scripts/build-wasm.js`, add `--check` to compare instead of write).

## Lifecycle

- **Install**: the user reviews the name, author, what it adds, every permission and the fingerprint, then installs (Plugin Store, or a native confirmation for a folder). A new plugin is on, unless it adds a profession another enabled plugin already adds: then it installs off, with a note.
- **Update**: a higher version of an installed plugin. If it asks for a permission the installed version lacks, it installs **off**, with a note, until the user turns it on.
- **Roll back**: the last 5 versions are kept; rolling back to one with fewer permissions keeps the plugin on.
- **Turn off / Remove**: a plugin that is off offers no tools, professions, templates or themes. Agents keep a profession name they were given. Removing deletes every kept version.
- An agent's approval is bound to the plugin version that was asked about: if the plugin changes or is turned off before the user approves, the call is refused.

## Tools for authors

```
npm run harness -- plugin new my-pack --name "My Pack"   # a data-only starter
npm run harness -- plugin validate my-pack                # checks it as install would
npm run harness -- plugin install --from my-pack --dir <world>
npm run harness -- plugin run <id> <tool> --input "text" --dir <world>
```

From the local API a plugin can only be read (`GET /v1/plugins`, `GET /v1/plugins/:id`) or turned off (`POST /v1/plugins/:id/off`); installing and turning on need the window or the command line.
