import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { SLOTS, slotAt, routineFor } from '../src/ui/crew-routines.mjs';
import { DISTRICTS, districtOf } from '../src/ui/colony-map.mjs';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ids = new Set(DISTRICTS.map((d) => d.id));
const hours = Array.from({ length: 24 }, (_, h) => h);

test('the day has four slots and every hour of the clock falls in one', () => {
  assert.deepEqual([...SLOTS], ['morning', 'afternoon', 'evening', 'night']);
  assert.deepEqual(hours.map(slotAt).join(' '),
    'night night night night night night morning morning morning morning morning morning ' +
    'afternoon afternoon afternoon afternoon afternoon afternoon evening evening evening evening night night');
  assert.equal(slotAt(24), 'night', 'hours wrap');
  assert.equal(slotAt(-1), 'night');
  assert.equal(slotAt(undefined), 'afternoon', 'no clock reads as midday');
  assert.equal(slotAt(9.5), 'afternoon', 'only whole hours are read');
});

// The world design: "June, the archivist, collects old shop directories. Kit, the engineer, builds
// tiny train stations. Moss, the reviewer, tends the night-blooming flowers."
test('June, Kit and Moss keep the routines of the world design', () => {
  const design = read('../docs/dream-colony/WORLD_DESIGN.md');
  assert.match(design, /June, the archivist, collects old shop directories\. Kit, the engineer, builds tiny train stations\. Moss, the reviewer, tends the night-blooming flowers\./);
  const june = { name: 'June', profession: 'Archivist' }, kit = { name: 'Kit', profession: 'Engineer' }, moss = { name: 'Moss', profession: 'Sentinel' };
  assert.deepEqual(routineFor(june, 9), { district: 'mall', doing: 'Hunting old shop directories along the Infinite Mall', slot: 'morning' });
  assert.deepEqual(routineFor(june, 14), { district: 'archive', doing: 'Filing the day’s directories in the Archive', slot: 'afternoon' });
  assert.deepEqual(routineFor(kit, 14), { district: 'engineering', doing: 'Building a tiny train station at the workbench', slot: 'afternoon' });
  assert.equal(routineFor(kit, 9).district, 'hypernet');
  assert.deepEqual(routineFor(moss, 23), { district: 'botanical', doing: 'Tending the night-blooming flowers', slot: 'night' });
  assert.equal(routineFor(moss, 9).doing, 'Asleep at home after the night round', 'the night gardener sleeps in');
  for (const who of [june, kit, moss]) {
    const day = hours.map((h) => routineFor(who, h));
    assert.ok(new Set(day.map((r) => r.district)).size >= 2, who.name + ' goes somewhere');
    assert.ok(day.some((r) => r.district === 'residential'), who.name + ' comes home');
  }
  assert.deepEqual(routineFor({ label: ' JUNE ' }, 14), routineFor(june, 14), 'the name is read whatever its case, from name or label');
  const three = (h) => [june, kit, moss].map((w) => routineFor(w, h).doing);
  for (const h of [9, 14, 20]) assert.equal(new Set(three(h)).size, 3, 'three distinct routines at ' + h + ':00');
  assert.deepEqual(three(23), ['Asleep at home', 'Asleep at home', 'Tending the night-blooming flowers'], 'only the night gardener is up at 23:00');
});

test('other crew follow their profession, strangers a plain day, and every routine names a real district', () => {
  const professions = ['Architect', 'Engineer', 'Oracle', 'Sentinel', 'Archivist', 'Caretaker'];
  const people = [...['June', 'Kit', 'Moss'].map((name) => ({ name })), ...professions.map((profession) => ({ name: 'Ada', profession })),
    { name: 'Ada', profession: 'Juggler' }, { name: 'constructor', profession: '__proto__' }, {}, null];
  for (const who of people) for (const h of hours) {
    const r = routineFor(who, h);
    assert.ok(ids.has(r.district), JSON.stringify(who) + ' at ' + h + ': ' + r.district);
    assert.ok(r.doing.length > 8 && !/[.!]$/.test(r.doing), 'a short line without its own full stop: ' + r.doing);
    assert.equal(r.slot, slotAt(h));
  }
  assert.equal(routineFor({ name: 'Ada', profession: 'Oracle' }, 23).district, 'observatory');
  assert.equal(routineFor({ name: 'Ada', profession: 'Engineer' }, 9).doing, 'Tidying the workbench', 'an engineer who is not Kit keeps the profession routine');
  assert.deepEqual(routineFor({ name: 'Ada', profession: 'Juggler' }, 14), { district: 'nexus', doing: 'Out for a walk around the Nexus', slot: 'afternoon' });
  assert.equal(routineFor({ name: 'constructor', profession: '__proto__' }, 3).doing, 'Asleep at home', 'object keys are not routines');
});

// Where a pawn is drawn. Off duty is read only while nothing is open; work always wins.
test('an idle member is drawn where the routine has them; a working one is drawn at work whatever the routine says', () => {
  const off = { district: 'botanical', doing: 'Tending the night-blooming flowers', slot: 'night' };
  assert.equal(districtOf({ agent: true, profession: 'Sentinel', status: 'idle', offDuty: off }), 'botanical');
  assert.equal(districtOf({ agent: true, profession: 'Sentinel', status: 'idle' }), 'residential', 'no routine: at home');
  assert.equal(districtOf({ agent: true, profession: 'Sentinel', status: 'idle', offDuty: { district: 'atlantis' } }), 'residential', 'an unknown district: at home');
  assert.equal(districtOf({ agent: true, profession: 'Sentinel', status: 'idle', offDuty: { district: 'constructor' } }), 'residential');
  assert.equal(districtOf({ role: 'Builder', status: 'idle' }), 'residential', 'staff without a routine stay home when idle');
  const atWork = districtOf({ agent: true, profession: 'Engineer', status: 'active' });
  assert.equal(districtOf({ agent: true, profession: 'Engineer', status: 'active', offDuty: off }), atWork, 'a stale routine never moves a working agent');
  assert.notEqual(atWork, 'botanical');
  assert.equal(districtOf({ agent: true, profession: 'Engineer', status: 'review', offDuty: off }), 'nexus', 'waiting for the founder is shown at the Nexus');
});

// "Walking, friendships and fiction never delay a run": the harness cannot even see them.
test('nothing that runs work reads a routine or the device clock for one', () => {
  for (const file of fs.readdirSync(new URL('../src/harness/', import.meta.url)).filter((f) => f.endsWith('.js'))) {
    const src = read('../src/harness/' + file);
    assert.doesNotMatch(src, /crew-routines|routineFor|offDuty|slotAt/, file);
  }
  const routines = read('../src/ui/crew-routines.mjs');
  assert.doesNotMatch(routines, /\bimport\b|window\.|mall\.call|setTimeout|setInterval|Date\b/, 'the routine tables are pure: no clock, no calls, no timers');
});
