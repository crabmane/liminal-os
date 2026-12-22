# Bundled world manifest v1

The internal registry reads `editions/godot/data/world_registry.json`. It is a data-only graph for builds of LIMINAL OS, not a community installer or executable SDK.

- `version`: integer 1.
- `worlds`: rows with stable `id`, a display `name`, `description`, and `accent` hex color.
- `links`: undirected pairs of existing world IDs. The bundled worlds are `mall`, `eternal-transit`, `somnia`, `afterhours`, and `dead-signal`. Only direct registered links can be boarded.
- The app rejects unknown IDs and invalid graph data before enabling the world directory. An ID is never a filesystem path.
- The manifest cannot request or grant tools, network access, permission changes, or provider access.

The future SDK phase must add isolated import/validation, version checks, a preview of requested capabilities, safe update/removal and rollback. Do not load scripts from user-provided manifests in this preview.

## Local Community Catalog (schema 1)

In World Directory select **Community world manifests**. Paste a JSON manifest, preview its exact effect, then approve. Example:

```json
{
  "schema": 1,
  "id": "community-quiet",
  "title": "Quiet Room",
  "version": 1,
  "description": "A local package card, not an installed scene.",
  "accent": "#AACCEF",
  "dependencies": {}
}
```

Only these seven keys are accepted. IDs are lowercase `community-` slugs with a 48-character maximum, independent of built-in destinations. Versions are positive integers, with updates requiring an increase. Dependencies map installed community IDs to minimum versions (up to six). The catalog rejects missing dependencies and cycles and blocks removing dependencies still in use. Each manifest is at most 4 KiB and each profile holds at most 20. There are no asset paths, URLs, scripts, native libraries or new capabilities. Install means registering metadata in your profile; it does not make a new destination traversable. Arbitrary scenes and executable extensions remain unsupported. A separate bounded tile layout, described below, can be loaded for a registered package.

## Local community tile room (v1)

For an installed package, choose **Review tile layout** and paste this separate JSON document:

```json
{"id":"community-quiet","version":1,"rows":["#####","#S.E#","#####"]}
```

Only `id`, `version`, and `rows` are accepted. ID and version must match an installed manifest. The grid must be rectangular, between 3 and 12 columns and 3 and 10 rows, under 960 UTF-8 bytes with the JSON wrapper. Use only `#` (wall), `.` (floor), `S` (one start) and `E` (one exit). The exit must be reachable through orthogonal moves. Preview the exact grid and approve, then select **Enter**. The bundled renderer draws the room; walls block movement, and reaching the exit is reported in text. Movement is temporary and separate from world travel, tasks and permissions. Removing or updating the package discards its layout and requires new approval. No assets, scripts, external URLs, or executable content can be loaded.

A saved room is checked against these rules every time the catalog opens. One that no longer passes (saved for another version of its package, larger than the limits, holding another character or key, cut short, or not text at all) is not offered and not loaded, and the catalog says so beside its package: "This build cannot read the tile room saved for <title>, so it is not offered. Approving a new layout replaces it." Opening the catalog leaves the saved room as it is. When a package already has a saved room, readable or not, the approval screen says "This replaces the existing tile layout." before the approval. A room saved under an ID that no installed package has is not listed.

## Install or update a manifest and tile map together (bundle schema 1)

In the Community Catalog choose **Install or update a manifest + tile bundle**. Paste a JSON object with exactly three keys:

```json
{
  "schema": 1,
  "manifest": {
    "schema": 1,
    "id": "community-rain-glass",
    "title": "Rain Glass Pavilion",
    "version": 1,
    "description": "A quiet glass walkway beyond a closed food court.",
    "accent": "#79AAB1",
    "dependencies": {}
  },
  "layout": {
    "id": "community-rain-glass",
    "version": 1,
    "rows": ["########", "#S..#..#", "###.#E.#", "#......#", "########"]
  }
}
```

The bundle is limited to 6 KiB, and the nested manifest and layout still obey their individual rules. A higher-version bundle replaces the prior map only after approval. Both the manifest and map commit in one profile update; a failed write keeps the prior pair. Dependency or prior map changes invalidate the review. A valid bundle enables **Enter** in the catalog, not a transit destination or new permissions. Removing a package still checks its dependents and clears its layout. No archives, filesystem paths, scripts, or external assets are supported.

The same bundle can be read from a file instead of pasted. On the bundle screen choose **Choose a bundle file** and pick one `.json` file. Choosing reads nothing: the next screen names the file and asks, and **Read this bundle file** reads it once, up to 6 KiB of UTF-8 text. What was read is checked and reviewed exactly like pasted text, and approval saves the text that was reviewed. The file is not read a second time and is never changed. **Back without reading** leaves it unread. A hidden file, a name without the `.json` extension, a folder, a file over the limit, a file that cannot be opened, text that is not UTF-8 or that starts with a byte order mark, and an empty file are each refused with a sentence on that screen. A bundle still cannot name a file or a path.

### Export a reviewed room

In the Community Catalog, select **Preview bundle export** next to an installed room. Review the manifest and tile grid, then copy the exact JSON. If the selected room changes while the preview is open, open a fresh preview before copying. The bundle includes only that one room and its dependency identifiers and minimum versions. It does not include dependency content, local accounts, other rooms, scripts, or assets. To move it to another profile, install its required dependencies there, then explicitly preview and approve the bundle import. Copying does not publish anything.
