'use strict';
// M12: recovery. A damaged harness.db is refused when the world opens and left unchanged, and a
// short recovery drill (kill -9 after a confirmed write and at seeded random moments) keeps the database intact
// and never runs a write twice. The drill's agents are scripted test fixtures, not AI.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Harness } = require('../src/harness');
const { drill } = require('../scripts/recovery-drill');
const { removeLater } = require('./tempdir');

test('a damaged harness.db is refused with a clear message and left byte for byte as it was', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-damaged-'));
  removeLater(dir);
  const h = new Harness(dir);
  h.createProject({ name: 'Garden' });
  for (let i = 0; i < 300; i++) h.events.append('harness.recovered', { tasks: i });
  h.close();
  const file = path.join(dir, 'harness.db'), good = fs.readFileSync(file);
  const cases = {
    'not a database': Buffer.from('not a database at all '.repeat(300)),
    'cut in half': good.subarray(0, Math.floor(good.length / 2)),
    'a page of zeros': Buffer.concat([good.subarray(0, 4096), Buffer.alloc(4096), good.subarray(8192)]),
  };
  for (const [label, bytes] of Object.entries(cases)) {
    for (const s of ['-wal', '-shm']) fs.rmSync(file + s, { force: true });
    fs.writeFileSync(file, bytes);
    assert.throws(() => new Harness(dir), (e) => e.code === 'HARNESS_DB_DAMAGED' && /left unchanged/.test(e.message), label);
    assert.equal(Buffer.compare(fs.readFileSync(file), bytes), 0, label);
  }
  fs.writeFileSync(file, good);
  const again = new Harness(dir);
  assert.equal(again.projects().length, 1);
  again.close();
});

test('recovery drill: kill -9 mid-work keeps the database intact and never repeats a write', async () => {
  const r = await drill({ seed: 7, kills: 12, tasks: 90 });
  assert.deepEqual(r.problems, []);
  assert.ok(r.kills >= 3, `killed ${r.kills} times`);
  assert.ok(r.killedMidWork >= 1, 'at least one kill landed with work in flight');
  assert.equal(r.checkpointRecovered, true, 'the exact after-write crash was recovered');
  assert.equal(r.writesRunTwice, 0);
  assert.deepEqual(r.statuses, { done: 90 });
});
