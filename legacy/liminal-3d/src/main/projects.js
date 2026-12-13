// Reads a folder's direct subfolders (names and modification times only) so the
// world can show one storefront per real project. Read-only; never opens files.
const fs = require('node:fs');
const path = require('node:path');

const ACTIVE_DAYS = 7;
const MAX_PROJECTS = 12;

function scanProjects(root, now = Date.now()) {
  const entries = fs.readdirSync(root, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
    .map((e) => {
      const full = path.join(root, e.name);
      const modifiedAt = fs.statSync(full).mtimeMs;
      return {
        name: e.name,
        path: full,
        modifiedAt,
        active: now - modifiedAt < ACTIVE_DAYS * 86400000,
      };
    })
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
    .slice(0, MAX_PROJECTS);
}

module.exports = { scanProjects, ACTIVE_DAYS, MAX_PROJECTS };
