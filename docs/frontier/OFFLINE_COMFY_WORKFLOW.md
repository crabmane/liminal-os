# Offline ComfyUI API-format inspector

## Use the actual desktop control

In the Electron edition, open **Executive Headquarters** from the Atrium
shortcut or existing conventional launcher. Find **Creative Studios · offline
ComfyUI graph inspector**, select **Open ComfyUI Workflow Inspector**, and
paste non-secret JSON you are authorized to inspect from ComfyUI's
**File → Export Workflow (API)**. Select **Inspect supplied workflow locally**.
The report displays the actual graph's node count, recorded link count,
familiar class labels, literal/link input counts per node, and recorded
source-output-to-target edges. Editing the paste invalidates the previous
result. Clear the paste explicitly or leave the current selection.

This is a deliberately small offline preflight, not a ComfyUI server,
workflow importer or execution client. It does not load any models, images,
plug-ins or files. The unprivileged renderer parses owner-pasted JSON
locally; there are no IPC calls, requests, providers, persistent receipts,
clipboard operations, writes or new runtime dependencies in this operation.
The supplied JSON and result are session-only. They are cleared on Finder,
idle modal, map-mode or district transition, project replacement, Stop/Resume
(including before acknowledgement), world changes or panel replacement.
Detached/stale callbacks cannot inspect under the old context. This is not
a guarantee of process-memory erasure or protection against a compromised
renderer; do not paste secrets.

## Supported subset and limits

See the official [API-format documentation](https://docs.comfy.org/development/api-development/workflow-api-format)
and [dependencies guide](https://docs.comfy.org/basic-concepts/dependencies).
API format differs from saved canvas layout JSON. This tool accepts the bare
API-format keyed graph, not the API request wrapper or canvas-save format:

- At most 128 KiB UTF-8, 128 nodes, 64 inputs per node, 512 linked inputs,
  lexical nesting depth 8 and 20,000 scanned structural/string tokens.
- Unique canonical decimal node IDs of up to nine digits; no leading zeros
  except zero itself. Exact required node fields: `class_type`, `inputs`.
  Optional `_meta` contains only optional `title`.
- Input values are bounded strings, finite numbers within JavaScript's safe
  integer magnitude, booleans, null, or an exact two-element link array
  [source node ID string, nonnegative integer output index 0–255]. Input
  values are counted, not interpreted or returned.
- Refuse duplicate keys (including escape-equivalent keys), unsafe prototype
  keys, malformed JSON, BOM, out-of-bound fields, nested literal structures,
  unsupported node metadata, malformed or dangling edges and cycles.
  Parallel edges and isolated nodes are permitted.
- Recognize six familiar class labels from the official example:
  CheckpointLoaderSimple, EmptyLatentImage, CLIPTextEncode, KSampler,
  VAEDecode, SaveImage. Other labels are listed as unrecognized/custom
  dependencies with names withheld. Some are legitimate built-in nodes;
  absence from this small catalogue is not proof that a node is missing
  from a ComfyUI installation. Input names/values, prompts, model names,
  arbitrary titles, paths, URLs and class names outside the example
  catalogue are never reflected in the report or error message.
- A valid structural report does **not** establish installed classes,
  model availability, output slot compatibility, input schemas/types,
  actual data flow, result quality, safety or executable status. The
  inspector refuses unsupported structures rather than claiming that an
  arbitrary valid ComfyUI workflow is invalid in ComfyUI.

No live service was contacted. The tests use independently authored
synthetic API-format graph data, not downloaded assets or ComfyUI source
code. No change to user project files or existing approvals is required.
Godot parity, native packaged UI acceptance, accessibility and performance
profiling, installed dependency discovery, optional authenticated API
connections, cancellation, real execution and media output remain open.
