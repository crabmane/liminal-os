'use strict';
// Explicit online release gate; deliberately separate from offline pack checks.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const COUNTS = ['info', 'low', 'moderate', 'high', 'critical', 'total'];
const DEPENDENCIES = ['prod', 'dev', 'optional', 'peer', 'peerOptional', 'total'];
const ARGS = ['audit', '--json', '--include=prod', '--include=dev',
  '--include=optional', '--include=peer', '--audit-level=low',
  '--offline=false', '--prefer-offline=false', '--prefer-online'];
function exactObject(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}

function validate(result) {
  if (!result || result.error || result.signal || result.status !== 0 || typeof result.stdout !== 'string')
    throw Error('npm audit did not complete successfully (including registry errors and timeouts).');
  let report;
  try { report = JSON.parse(result.stdout); }
  catch { throw Error('npm audit returned malformed JSON.'); }
  if (!exactObject(report, ['auditReportVersion','vulnerabilities','metadata'])
    || report.auditReportVersion !== 2 || !exactObject(report.vulnerabilities, [])
    || !exactObject(report.metadata, ['vulnerabilities','dependencies'])
    || !exactObject(report.metadata.vulnerabilities, COUNTS)
    || !COUNTS.every(k => report.metadata.vulnerabilities[k] === 0))
    throw Error('npm audit did not report a recognized, entirely zero-vulnerability result.');
  // npm's zero report has no string values. Reject ambiguous duplicate or
  // escaped member spellings even when JSON.parse would normalize them.
  const memberCount = 3 + 2 + COUNTS.length + DEPENDENCIES.length;
  if (result.stdout.includes('\\') || [...result.stdout.matchAll(/"[a-zA-Z]+"\s*:/g)].length !== memberCount)
    throw Error('npm audit returned ambiguous JSON members.');
  const deps = report.metadata.dependencies;
  if (!exactObject(deps, DEPENDENCIES)
    || !DEPENDENCIES.every(k => Number.isSafeInteger(deps[k]) && deps[k] >= 0)
    || deps.dev < 1 || deps.total < 1)
    throw Error('npm audit dependency coverage is missing or malformed (development dependencies required).');
  return true;
}

function main() {
  const cli = process.env.npm_execpath;
  if (!cli || path.basename(cli) !== 'npm-cli.js')
    throw Error('Run this explicit gate with npm run release:audit.');
  const result = spawnSync(process.execPath, [cli, ...ARGS], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 120000,
    maxBuffer: 8 * 1024 * 1024, windowsHide: true
  });
  validate(result);
  console.log('Full npm audit: zero vulnerabilities (including development dependencies).');
}
if (require.main === module) {
  try { main(); }
  catch (error) { console.error('Release audit failed: ' + error.message); process.exitCode = 1; }
}
module.exports = { validate, ARGS };
