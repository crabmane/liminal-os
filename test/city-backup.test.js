'use strict';
// M11 of the Infinite City: the city in a world's backup. A world with a rearranged city and an
// imported model is backed up from Maintenance's own code, the live city is then damaged, and the
// backup is restored into a new profile: the city there is the one that was backed up.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Multiverse } = require('../src/core/multiverse');
const { LayoutStore } = require('../src/core/layout');
const { CityStore } = require('../src/core/city-store');
const { exportBackup, restoreBackup, inspectBackup } = require('../src/core/backup');

test('a world backup holds the city: edits, undo history, imported models and the audit lines come back in a restored profile', async (t) => {
  const city = await import('../src/core/city/index.mjs');
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-city-backup-')));
  const worlds = new Multiverse(path.join(parent, 'source')), open = [];
  t.after(() => { for (const l of open.reverse()) { try { l.close(); } catch {} } worlds.close(); fs.rmSync(parent, { recursive: true, force: true }); });
  const mall = worlds.active, layout = new LayoutStore(mall.root), store = new CityStore(layout);
  open.push(layout);
  store.alter('central.city-hall', { name: 'Town Hall' });
  store.place({ name: 'Annex', type: 'vacant', style: 'hall', floors: 3, x: 3 * 64 + 20, z: -4 * 64 + 20, w: 12, d: 10 });
  store.setTheme('dusk');
  const model = store.addModel('Car', city.partToGlb('car'));
  store.placeModel({ asset: model.id, x: 3 * 64 + 40, z: -4 * 64 + 40 });
  const before = store.state(), mesh = store.modelMesh(model.id), log = store.log(50).length;

  const archive = exportBackup(mall, parent);
  assert.ok([...inspectBackup(archive.folder).data.keys()].includes('housing.db'), 'the file that holds the city is in the backup');

  // The live city is then lost.
  layout.db.prepare("UPDATE city_state SET edits='{gone'").run();
  assert.throws(() => store.state(), (e) => e.code === 'CITY_DAMAGED');

  const restored = restoreBackup(archive.folder, path.join(parent, 'restored'));
  const layout2 = new LayoutStore(restored), store2 = new CityStore(layout2);
  open.push(layout2);
  const after = store2.state();
  assert.deepEqual(after.edits, before.edits, 'every edit is back: the rename, the placed building, the theme, the placed model');
  assert.equal(after.seed, before.seed);
  assert.equal(after.revision, before.revision);
  assert.equal(after.canUndo, true, 'and so is the undo history');
  assert.deepEqual(store2.models().map((m) => m.id), [model.id]);
  assert.deepEqual(store2.modelMesh(model.id).size, mesh.size, 'the imported model\'s own bytes came with it');
  assert.equal(store2.log(50).length, log, 'and the audit lines');
  assert.equal(store2.undo().edits.models.length, 0, 'undo works in the restored city');
});
