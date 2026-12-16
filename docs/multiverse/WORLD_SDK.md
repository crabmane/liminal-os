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

Only these seven keys are accepted. IDs are lowercase `community-` slugs with a 48-character maximum, independent of built-in destinations. Versions are positive integers, with updates requiring an increase. Dependencies map installed community IDs to minimum versions (up to six). The catalog rejects missing dependencies and cycles and blocks removing dependencies still in use. Each manifest is at most 4 KiB and each profile holds at most 20. There are no asset paths, URLs, scripts, native libraries or new capabilities. Install means registering metadata in your profile; it does not make a new destination traversable. A safe scene loader and versioned content support remain future work.
