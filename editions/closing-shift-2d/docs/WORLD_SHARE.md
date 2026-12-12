# Multiverse · Receipt summary sharing

Share a receipt only between explicitly selected world/project scopes. Preview gives the exact allowlisted summary and its fingerprint without creating or modifying a file. Commit requires the same fingerprint and separate literal source and destination approvals. Any scope change requires a new preview.

Shared: source world/receipt ID, destination world/project ID, review status, check timestamp, and before/after counts. Never shared: paths, article or file bodies, linked targets, proposed patches, local notes, model inputs/answers or authorization grants. An imported summary is a review reference, not a local execution receipt or permission to perform any action.

Each destination world owns its SQLite summary store, and listings return records only from the selected destination project. The same receipt and destination are idempotent; no existing import can be overwritten. Archiving blocks both preview and access to the destination until restored. The workflow backup format does not include the summary side store. This feature requires no internet or model access.

Run `node --test test/world-share.test.js` with Node 24 to verify scope checks, required approvals, privacy, duplicate behavior, and persistence.
