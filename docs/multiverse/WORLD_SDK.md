# Bundled world manifest v1

The internal registry reads `editions/godot/data/world_registry.json`. It is a data-only graph for builds of LIMINAL OS, not a community installer or executable SDK.

- `version`: integer 1.
- `worlds`: rows with stable `id`, a display `name`, `description`, and `accent` hex color.
- `links`: undirected pairs of existing world IDs. The bundled worlds are `mall`, `eternal-transit`, `somnia`, `afterhours`, and `dead-signal`. Only direct registered links can be boarded.
- The app rejects unknown IDs and invalid graph data before enabling the world directory. An ID is never a filesystem path.
- The manifest cannot request or grant tools, network access, permission changes, or provider access.

The future SDK phase must add isolated import/validation, version checks, a preview of requested capabilities, safe update/removal and rollback. Do not load scripts from user-provided manifests in this preview.
