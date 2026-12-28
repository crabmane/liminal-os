'use strict';
// Writes the city's modular kit as files other tools can open:
//   assets/city/kit/<id>.glb     one binary glTF per part, straight from src/core/city/kit.mjs
//   assets/city/manifest.json    names, sizes, triangle counts, the SHA-256 of each file, the licence
//   docs/city/KIT.md             the same list as a document
// `node scripts/city-assets.js` rewrites them; `--check` fails when any is out of date
// (npm test runs the same comparison). The files are original work of this project: every part is
// built from the four unit solids in src/core/city/meshes.mjs, with no texture and no outside asset.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const city = require('../src/core/city/index.mjs');

const ROOT = path.join(__dirname, '..');
const KIT_DIR = 'assets/city/kit', MANIFEST = 'assets/city/manifest.json', DOC = 'docs/city/KIT.md';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const stops = (p) => (p.round ? `a circle of ${p.round} m` : p.collision.length ? `${p.collision.length} box${p.collision.length > 1 ? 'es' : ''}` : 'nothing');

function build() {
  const files = new Map(), parts = [];
  for (const p of city.KIT) {
    const bytes = Buffer.from(city.partToGlb(p.id)), read = city.readGlb(bytes), file = `${KIT_DIR}/${p.id}.glb`;
    files.set(file, bytes);
    parts.push({ id: p.id, name: p.name, category: p.category, file: `kit/${p.id}.glb`, size: p.size, triangles: read.triangles, bytes: bytes.length, sha256: sha(bytes),
      collision: p.collision.length, round: p.round ?? 0, slots: [...new Set(p.solids.map((s) => s[7]).filter((c) => c[0] === '$'))].sort(), use: p.use ?? null });
  }
  const manifest = { format: 'liminal-city-kit/1', contract: city.FORMAT, license: 'MIT', author: 'LIMINAL OS contributors', source: 'src/core/city/kit.mjs',
    units: 'metres', up: '+Y', front: '+Z', origin: 'centre of the base', collisionSuffix: '-colonly', parts };
  const lines = ['# The Infinite City: the modular kit', '',
    'Written by `node scripts/city-assets.js` from `src/core/city/kit.mjs`; `npm test` fails if this file or the files it lists fall behind it.', '',
    `${parts.length} original parts, ${parts.reduce((n, p) => n + p.triangles, 0)} triangles in all. Each is one \`.glb\` in \`assets/city/kit/\`: metres, +Y up, the front facing +Z, the origin at the centre of the base, flat colours and no texture. How they are made and checked is in [ASSET_PIPELINE.md](ASSET_PIPELINE.md).`, ''];
  for (const category of city.CATEGORIES) {
    lines.push(`## ${category[0].toUpperCase()}${category.slice(1)}`, '', '| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |', '| --- | --- | --- | --- | --- |');
    for (const p of city.KIT.filter((x) => x.category === category)) lines.push(`| ${p.name} | \`${p.id}\` | ${p.size.join(' × ')} | ${parts.find((x) => x.id === p.id).triangles} | ${stops(p)} |`);
    lines.push('');
  }
  files.set(MANIFEST, Buffer.from(JSON.stringify(manifest, null, 1) + '\n'));
  files.set(DOC, Buffer.from(lines.join('\n')));
  return files;
}
// The files that are missing, different, or left over from a part that no longer exists.
function stale(root = ROOT) {
  const made = build(), out = [];
  for (const [file, bytes] of made) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) { out.push(file); continue; }
    const have = fs.readFileSync(full);
    if (!(file.endsWith('.glb') ? have.equals(bytes) : have.toString('utf8').replace(/\r\n/g, '\n') === bytes.toString('utf8'))) out.push(file);
  }
  const dir = path.join(root, KIT_DIR);
  if (fs.existsSync(dir)) for (const name of fs.readdirSync(dir)) if (!made.has(`${KIT_DIR}/${name}`)) out.push(`${KIT_DIR}/${name}`);
  return out;
}
// --read <folder>: open every .glb of another folder (for example Blender's own export of the kit)
// with the app's reader, the same one that gates an imported asset, and compare it with the kit.
function readFolder(folder) {
  let failed = 0;
  for (const p of city.KIT) {
    const file = path.join(folder, p.id + '.glb');
    try {
      const r = city.readGlb(fs.readFileSync(file)), size = [0, 1, 2].map((i) => r.max[i] - r.min[i]);
      const fits = size.every((v, i) => v <= p.size[i] + 0.002 && v >= p.size[i] * 0.85 - 0.002);
      if (!fits) { failed++; console.error(`${p.id}: ${size.map((v) => v.toFixed(3)).join(' × ')} m, the kit says ${p.size.join(' × ')}`); }
    } catch (e) { failed++; console.error(`${p.id}: ${e.message}`); }
  }
  console.log(`Read ${city.KIT.length} parts from ${folder} with the app's reader: ${failed ? failed + ' differ' : 'all match the kit'}.`);
  return failed;
}
if (require.main === module) {
  if (process.argv.includes('--read')) process.exit(readFolder(path.resolve(process.argv[process.argv.indexOf('--read') + 1])) ? 1 : 0);
  if (process.argv.includes('--check')) {
    const old = stale();
    if (old.length) { console.error('Out of date: ' + old.slice(0, 8).join(', ') + (old.length > 8 ? ` and ${old.length - 8} more` : '') + '. Run node scripts/city-assets.js.'); process.exit(1); }
    console.log('City kit files are current.');
  } else {
    const made = build(), dir = path.join(ROOT, KIT_DIR);
    fs.mkdirSync(dir, { recursive: true });
    for (const name of fs.readdirSync(dir)) if (!made.has(`${KIT_DIR}/${name}`)) fs.unlinkSync(path.join(dir, name));
    for (const [file, bytes] of made) { fs.mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true }); fs.writeFileSync(path.join(ROOT, file), bytes); }
    console.log(`Wrote ${made.size - 2} parts to ${KIT_DIR}, ${MANIFEST} and ${DOC}.`);
  }
}
module.exports = { build, stale, KIT_DIR, MANIFEST, DOC };
