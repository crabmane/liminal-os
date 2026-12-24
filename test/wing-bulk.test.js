'use strict';
// What the Godot edition's wings are held to: whole blocks of nooks, and the Crew Neighborhood's plan.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LayoutStore } = require('../src/core/layout');
const { removeLater } = require('./tempdir');

test('blocks of nooks are furnished, cleared and undone as the evidence shared with the Godot edition says', (t) => {
  const { walks } = require('../editions/godot/tests/fixtures/bulk-parity.json');
  assert.ok(walks.flat().some(step => step[5] > 0) && walks.flat().some(step => /Undo would add 250/.test(step[3])));
  for (const walk of walks) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-bulk-'));
    removeLater(dir);
    const store = new LayoutStore(dir), { seed } = store.current();
    t.after(() => store.close());
    for (const [index, [act, where, item, error, changed, skipped, totals]] of walk.entries()) {
      let said = null, result = null;
      try {
        if (act === 'set') store.wingSet(seed, where, item);
        else result = act === 'many' ? store.wingSetMany(seed, where, item) : act === 'clear' ? store.wingClear(seed) : store.wingUndo(seed);
      } catch (e) { said = e.message; }
      assert.equal(said, error, 'step ' + index);
      assert.deepEqual(result && result.changed.map(([x, y, next]) => [x + ',' + y, next]).sort(([a], [b]) => a < b ? -1 : 1), changed, 'step ' + index);
      assert.equal(result?.skipped ?? null, skipped);
      const { here, total, undo } = store.wingOverview(seed);
      assert.deepEqual([here, total, undo], totals, 'after step ' + index);
    }
  }
});

test('the plan the Godot edition draws is the Crew Neighborhood', async () => {
  const { HOOD, HOMES, HOOD_THEME, NAMES, hoodKind, hoodOpen } = await import('../src/ui/neighborhood.mjs');
  const { plan, open, homes, names, theme } = require('../editions/godot/data/neighborhood.json');
  assert.deepEqual([plan.length, ...plan.map(row => row.length)], [HOOD.h, ...Array(HOOD.h).fill(HOOD.w)]);
  plan.forEach((row, y) => [...row].forEach((kind, x) => {
    assert.equal(hoodKind(HOOD.x + x, HOOD.y + y), kind);
    assert.equal(hoodOpen(HOOD.x + x, HOOD.y + y), open.includes(kind));
  }));
  assert.deepEqual(homes.map(pair => pair.map(([x, y]) => [HOOD.x + x, HOOD.y + y])), HOMES.map(pair => pair.map(at => [...at])));
  assert.deepEqual([names, theme], [{ ...NAMES }, { ...HOOD_THEME }]);
});
