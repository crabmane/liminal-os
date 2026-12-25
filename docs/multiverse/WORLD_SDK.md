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

## Local community tile room (layout schemas 1 to 3)

For an installed package, choose **Review tile layout** and paste this separate JSON document:

```json
{"id":"community-quiet","version":1,"rows":["#####","#S.E#","#####"]}
```

Only `id`, `version`, and `rows` are accepted. ID and version must match an installed manifest. The grid must be rectangular, between 3 and 12 columns and 3 and 10 rows, under 960 UTF-8 bytes with the JSON wrapper. Use only `#` (wall), `.` (floor), `S` (one start) and `E` (one exit). The exit must be reachable through orthogonal moves. Preview the exact grid and approve, then select **Enter**. The room is drawn in the main view with the pieces of this build, in the manifest's accent colour mixed into quieter ones. Walk with the arrow keys, the pointer or the four **Move** buttons; walls block movement, and reaching the exit is reported in text. Enter on the exit, Escape or **Leave room** goes back to the catalog. Movement is temporary and separate from world travel, tasks and permissions. Removing or updating the package discards its layout and requires new approval. No assets, scripts, external URLs, or executable content can be loaded.

### Furniture (layout schema 2)

A layout with a fourth key, `"schema": 2`, may also place furniture, one letter a tile:

| Letter | Piece | Letter | Piece |
| --- | --- | --- | --- |
| `T` | table | `K` | bookcase |
| `B` | bench | `C` | crates |
| `L` | lamp, which lights the tiles around it | `W` | still water |
| `P` | plant | `R` | rug, the only piece that is walked on |

Everything else stands in the way, and the exit must still be reachable. The pieces belong to this build: a map can choose and place them, and cannot bring one, name a file or change how one behaves. The review counts them before anything is saved. Any other letter, schema or key is refused. A layout without furniture needs no schema and stays as it was. An older build refuses a schema 2 layout: it does not offer the room and leaves the saved text alone.

### Doors and notices (layout schema 3)

With `"schema": 3` a layout has two more keys, `doors` and `notices`, both required even when empty (`{}`), and may be up to 2400 bytes long. The map marks the place and the key says the rest:

- `1` to `4` are doors. `"doors": {"1": "community-night-kiosk"}` gives the ID of the package whose room lies behind. A door is walked on, and has to be reachable. It cannot lead to its own room, to a world, a file or an address. The other room does not have to be installed, and naming it here is not a dependency, so two rooms may lead to each other. Until that package and its room are installed the door is drawn shut and says so. **Go through the door** or Enter on it leads on; whoever comes through arrives at the door that leads back, if there is one, and otherwise at the start.
- `a` to `f` are notices. `"notices": {"a": "Rain is collected here."}` gives the words, up to 160 bytes of plain text on one line. It has at least one letter or digit and one space at a time: an ordinary one, a no-break space or the full-width space. Refused are line breaks, `<`, `>`, `://`, double quotation marks and what looks like them (`"`, `“`, `”`, two apostrophes together; `«` and `»` are fine), characters that cannot be seen or that turn the writing direction, and piles of accents. Beside the map and in the review a notice has a bar down its side that no text of the application has, so that whatever it says can be told from the application's own voice. A notice stands in the way and is read from any of the four tiles beside it, always introduced as what a notice says.

Each mark is used once in the map and has exactly one entry; a mark without an entry or an entry without a mark is refused. The review tells where every door leads, with the package ID, and prints every notice before anything is saved.

A saved room is checked against these rules every time the catalog opens. One that no longer passes (saved for another version of its package, larger than the limits, holding another character or key, cut short, or not text at all) is not offered and not loaded, and the catalog says so beside its package: "This build cannot read the tile room saved for <title>, so it is not offered. Approving a new layout replaces it." Opening the catalog leaves the saved room as it is. When a package already has a saved room, readable or not, the approval screen says "This replaces the existing tile layout." before the approval. A room saved under an ID that no installed package has is not listed.

## Install or update a manifest and tile map together (bundle schema 1)

In the Community Catalog choose **Install or update a manifest + tile bundle**. Paste a JSON object with exactly three keys. **Fill in an example bundle** puts this one, a furnished room, in the field, and **Fill in the room next door** the one behind its door:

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
    "schema": 3,
    "id": "community-rain-glass",
    "version": 1,
    "rows": [
      "############",
      "#PK1KL..WWW#",
      "#S....R.WWW#",
      "#..TB.R..aP#",
      "#..B..R....#",
      "#P....R.CC.#",
      "##.######..#",
      "#L..B......E",
      "############"
    ],
    "doors": {"1": "community-night-kiosk"},
    "notices": {"a": "Rain is collected here. Please do not ask from where."}
  }
}
```

The bundle is limited to 6 KiB, and the nested manifest and layout still obey their individual rules. A higher-version bundle replaces the prior map only after approval. Both the manifest and map commit in one profile update; a failed write keeps the prior pair. Dependency or prior map changes invalidate the review. A valid bundle enables **Enter** in the catalog, not a transit destination or new permissions. Removing a package still checks its dependents and clears its layout. No archives, filesystem paths, scripts, or external assets are supported.

The same bundle can be read from a file instead of pasted. On the bundle screen choose **Choose a bundle file** and pick one `.json` file. Choosing reads nothing: the next screen names the file and asks, and **Read this bundle file** reads it once, up to 6 KiB of UTF-8 text. What was read is checked and reviewed exactly like pasted text, and approval saves the text that was reviewed. The file is not read a second time and is never changed. **Back without reading** leaves it unread. A hidden file, a name without the `.json` extension, a folder, a file over the limit, a file that cannot be opened, text that is not UTF-8 or that starts with a byte order mark, and an empty file are each refused with a sentence on that screen. A bundle still cannot name a file or a path.

### Export a reviewed room

In the Community Catalog, select **Preview bundle export** next to an installed room. Review the manifest and tile grid, then copy the exact JSON. If the selected room changes while the preview is open, open a fresh preview before copying. The bundle includes only that one room and its dependency identifiers and minimum versions. It does not include dependency content, local accounts, other rooms, scripts, or assets. To move it to another profile, install its required dependencies there, then explicitly preview and approve the bundle import. Copying does not publish anything.

### Safe removal synchronization (2026-12-25 UTC)

The data-only community package removal preview/confirmation is now combined
with the native Update Center, license-bearing distribution and staged-release
preflight candidate. The approval covers the exact selected manifest, access
settings, dependencies and validated registry/layout graph. A stale preview or
remaining dependent package refuses removal rather than deleting files. The
actual Godot 4.8 source `WORLD_SDK_SMOKE_OK`, `GODOT_COMMUNITY_CATALOG_OK`,
`GODOT_COMMUNITY_BUNDLE_FILE_OK` and the 84 Update Center assertions passed in
isolated profiles. No native graphical, final archive or physical-device
validation is claimed. The source change requires new package evidence before
release; previous seven archive hashes were for an earlier runtime tree.
