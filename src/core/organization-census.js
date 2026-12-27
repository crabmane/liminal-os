'use strict';
// Explicitly approved local MCP invocation, not a runtime or tenant auth service.
// The existing organization catalogue selects the next launch; the scope below
// is restricted to that organization's original (default) world only.
const fs = require('node:fs');
const path = require('node:path');
const { OrganizationRegistry } = require('./organizations');
const { snapshotCivilization } = require('../harness/civilization-report');
const { snapshotOperations } = require('../harness/operations-report');
const { snapshotResourceUsage } = require('../harness/resource-usage-report');

function identity(file, kind, optional = false) {
  let st;
  try { st = fs.lstatSync(file, { bigint: true }); }
  catch (err) {
    if (optional && err.code === 'ENOENT') return null;
    throw Error('Existing organization storage is unavailable.');
  }
  // The profile paths below are canonical. Never permit a linked DB/root.
  if (st.isSymbolicLink() || fs.realpathSync(file) !== file ||
      (kind === 'directory' ? !st.isDirectory() : !st.isFile() || st.nlink !== 1n))
    throw Error('Organization storage is redirected.');
  // The catalogue inode and timestamps bind the owner's explicit selection
  // even if another selection is made and then reverted between calls.
  return [st.dev, st.ino, ...(kind === 'catalogue' ? [st.mtimeNs, st.ctimeNs, st.size] : [])].join(':');
}

// The approved scope is shared, not the tool grants: each explicit invocation
// chooses one fixed counts-only snapshot. No client can supply a read function.
function scopedReader(base, approvedId, snapshot, revokeOnReadError=false) {
  if (typeof base !== 'string' || !path.isAbsolute(base) || typeof approvedId !== 'string')
    throw Error('Pass the approved absolute installation profile and selected organization ID.');
  // Profile root itself must not be a link. A platform parent alias is
  // normalized by the registry, while its own storage boundaries are checked.
  const registry = new OrganizationRegistry(base);
  if (registry.selectedId !== approvedId) throw Error('Organization selection does not match the approval.');
  const profile = fs.realpathSync(registry.profileFor(approvedId));
  const dir = path.join(profile, 'harness'), db = path.join(dir, 'harness.db');
  const catalogue = path.join(fs.realpathSync(registry.base), '.enterprise', 'catalogue.json');
  const paths = [[profile, 'directory'], [dir, 'directory'], [db, 'file'], [catalogue, 'catalogue', true]];
  const fingerprints = paths.map(args => identity(...args));
  let revoked = false;
  function validate() {
    if (revoked) throw Error('Organization census approval expired.');
    try {
      // profileFor rechecks the exact original catalogue bytes, selected
      // directory, database and sidecar link preflight without opening Harness.
      if (fs.realpathSync(registry.profileFor(approvedId)) !== profile ||
          paths.some((args, i) => identity(...args) !== fingerprints[i])) throw Error();
    } catch {
      revoked = true;
      throw Error('Organization census approval expired.');
    }
  }
  validate();
  return () => {
    validate();
    // Existing portable counts-only contract. Opens SQLite read-only/query-only
    // per call, preserving queued tasks, workspace and memory content.
    try {
      const result = snapshot(dir);
      validate();
      return result;
    } catch(e) {
      if (revokeOnReadError) revoked = true;
      throw e;
    }
  };
}

const organizationCensus = (base,approvedId)=>scopedReader(base,approvedId,snapshotCivilization);
const organizationOperations = (base,approvedId)=>scopedReader(base,approvedId,snapshotOperations,true);
const organizationResourceUsage = (base,approvedId)=>scopedReader(base,approvedId,snapshotResourceUsage,true);
// Native client obtains the same revocable identity boundary without reading
// ledger contents or launching an execution runtime. The snapshot is child-only.
const organizationResourceUsageScope = (base,approvedId)=>scopedReader(base,approvedId,()=>true,true);
module.exports = { organizationCensus, organizationOperations, organizationResourceUsage, organizationResourceUsageScope };
