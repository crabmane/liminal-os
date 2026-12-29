'use strict';
// A CycloneDX 1.7 list of this app's parts, from package.json and package-lock.json alone. Only
// Electron ships; every other package is a build tool, so its scope is "excluded". The same files
// give the same bytes. Written to release/SBOM.cdx.json.
const fs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const SHIPPED = new Set(['electron']);
const nameOf = (key) => key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
const purl = (name, version) => `pkg:npm/${name.replace(/^@/, '%40')}@${version}`;

function parts(lock) {
  const seen = new Map();
  for (const [key, p] of Object.entries(lock.packages || {})) {
    if (!key) continue;
    const name = p.name || nameOf(key), id = purl(name, p.version);
    if (seen.has(id)) continue;
    const [algorithm, digest] = String(p.integrity || '').split(' ')[0].split('-');
    seen.set(id, { type: 'library', 'bom-ref': id, name, version: p.version, scope: SHIPPED.has(name) ? 'required' : 'excluded', purl: id,
      ...(p.license ? { licenses: [/\s(OR|AND|WITH)\s/.test(p.license) ? { expression: p.license } : { license: { id: p.license } }] } : {}),
      ...(algorithm === 'sha512' ? { hashes: [{ alg: 'SHA-512', content: Buffer.from(digest, 'base64').toString('hex') }] } : {}) });
  }
  return [...seen.values()].sort((a, b) => (a.purl < b.purl ? -1 : a.purl > b.purl ? 1 : 0));
}

function sbom(pkg, lock, time) {
  const components = parts(lock);
  const app = { type: 'application', 'bom-ref': purl(pkg.name, pkg.version), name: pkg.name, version: pkg.version, licenses: [{ license: { id: pkg.license } }] };
  const h = createHash('sha256').update(JSON.stringify([app, components, time])).digest('hex');
  const uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  return { $schema: 'http://cyclonedx.org/schema/bom-1.7.schema.json', bomFormat: 'CycloneDX', specVersion: '1.7', serialNumber: 'urn:uuid:' + uuid, version: 1,
    metadata: { timestamp: time, component: app }, components };
}

// SOURCE_DATE_EPOCH, or else the time of the commit being built.
function stamp(root, env) {
  let seconds = env.SOURCE_DATE_EPOCH;
  if (!seconds) seconds = execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: root, encoding: 'utf8' }).trim();
  if (!/^\d{1,11}$/.test(seconds)) throw Error('SOURCE_DATE_EPOCH is a number of seconds.');
  return new Date(Number(seconds) * 1000).toISOString();
}
const json = (root, f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));

function write(root, env = process.env) {
  const out = path.join(root, 'release', 'SBOM.cdx.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(sbom(json(root, 'package.json'), json(root, 'package-lock.json'), stamp(root, env)), null, 2) + '\n');
  return out;
}
// What the written list and the lockfile disagree about.
function problems(root) {
  let doc;
  try { doc = json(root, 'release/SBOM.cdx.json'); } catch { return ['release/SBOM.cdx.json is missing or not JSON. Run npm run sbom.']; }
  const want = new Set(parts(json(root, 'package-lock.json')).map((c) => c.purl)), have = new Set((doc.components || []).map((c) => c.purl));
  return [...[...want].filter((p) => !have.has(p)).map((p) => `The SBOM does not list ${p}.`), ...[...have].filter((p) => !want.has(p)).map((p) => `The SBOM lists ${p}, which the lockfile does not have.`)];
}

module.exports = { sbom, write, problems };
if (require.main === module) console.log(write(path.join(__dirname, '..')));
