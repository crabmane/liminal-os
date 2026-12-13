// The modelled props (scripts/blender/props.py) ship as one GLB; world.js looks them up by node name.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('props.glb holds every prop world.js asks for, standing on the floor', () => {
  const buf = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'models', 'props.glb'));
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  const len = buf.readUInt32LE(12);
  assert.equal(buf.toString('ascii', 16, 20), 'JSON');
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + len));
  const roots = gltf.scenes[gltf.scene ?? 0].nodes.map((i) => gltf.nodes[i]);
  const names = roots.map((n) => n.name).sort();
  assert.deepEqual(names, ['cabinet', 'car', 'chair', 'checkout', 'desk', 'dumpster', 'monitor', 'pallet', 'shelf', 'shrub', 'streetlight']);
  for (const n of roots) assert.ok(!n.translation || n.translation.every((v) => Math.abs(v) < 1e-6), `${n.name} exported at the origin`);
  for (const n of roots) {
    const prims = gltf.meshes[n.mesh].primitives;
    const minY = Math.min(...prims.map((p) => gltf.accessors[p.attributes.POSITION].min[1]));
    assert.ok(Math.abs(minY) < 0.01, `${n.name} sits on y = 0 (min ${minY})`);
  }
});
