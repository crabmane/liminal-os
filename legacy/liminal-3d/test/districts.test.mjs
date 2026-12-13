import test from 'node:test';
import assert from 'node:assert/strict';
import { screenFor, DESKS, cartonLayout } from '../src/renderer/districts.js';
import { zoneAt, resolveCircle } from '../src/renderer/collision.js';
import { mixFor } from '../src/renderer/audio.js';

test('an office screen shows its own agent\'s live state', () => {
  const a = { id: 1, name: 'Claude', status: 'idle' };
  assert.equal(screenFor(a, []).state, 'idle');
  assert.equal(screenFor(a, [{ agent_id: 2, status: 'running' }]).state, 'idle', 'another agent\'s task');
  assert.equal(screenFor(a, [{ agent_id: 1, status: 'waiting_approval' }]).state, 'waiting');
  assert.equal(screenFor(a, [{ agent_id: 1, status: 'waiting_approval' }, { agent_id: 1, status: 'verifying' }]).state, 'working');
  assert.equal(screenFor({ ...a, status: 'working' }, [{ agent_id: 1, status: 'done' }]).state, 'working');
  assert.equal(screenFor(a, [{ agent_id: 1, status: 'failed' }]).state, 'idle');
  for (const [x, z] of DESKS) assert.equal(zoneAt(x, z), 'OFFICE');
});

test('one carton per backup, stacked on pallets, never more than shown', () => {
  const pallets = [[0, 0], [5, 0]];
  assert.deepEqual(cartonLayout(0, { pallets }), { cartons: [], overflow: 0 });
  const { cartons, overflow } = cartonLayout(5, { pallets });
  assert.equal(cartons.length, 5);
  assert.equal(overflow, 0);
  assert.deepEqual(cartons.slice(0, 4).map((c) => +c.y.toFixed(3)), [0.15, 0.75, 1.35, 1.95], 'first stack rises');
  assert.notDeepEqual([cartons[4].x, cartons[4].z], [cartons[0].x, cartons[0].z], 'fifth starts a new stack');
  for (const c of cartons) assert.ok(Math.abs(c.x) < 0.7 && Math.abs(c.z) < 0.7, 'on the first pallet');
  const full = cartonLayout(40, { pallets });
  assert.equal(full.cartons.length, 32);
  assert.equal(full.overflow, 8);
  assert.ok(full.cartons.slice(16).every((c) => Math.abs(c.x - 5) < 0.7), 'second pallet used');
});

test('the HUD names the new areas, which sound indoors', () => {
  assert.equal(zoneAt(4, -34.4), 'BACK ROOM');
  assert.equal(zoneAt(11, -34.4), 'SERVICE CORRIDOR');
  assert.equal(zoneAt(23, -34.4), 'OFFICE');
  assert.equal(zoneAt(36, -35), 'WAREHOUSE');
  assert.equal(zoneAt(11, -30), 'FORECOURT', 'outside the corridor walls');
  const on = { enabled: true, volume: 100 };
  for (const z of ['SERVICE CORRIDOR', 'OFFICE', 'WAREHOUSE']) assert.notDeepEqual(mixFor(z, on), mixFor('FORECOURT', on));
});

test('the corridor is walkable but its walls hold', () => {
  const walls = [{ minX: 5, maxX: 18, minZ: -35.7, maxZ: -35.5 }, { minX: 5, maxX: 18, minZ: -33.3, maxZ: -33.1 }];
  const p = resolveCircle({ x: 11, z: -34.4 }, 0.3, walls);
  assert.deepEqual([p.x, p.z], [11, -34.4]);
  const q = resolveCircle({ x: 11, z: -33.3 }, 0.3, walls);
  assert.ok(q.z <= -33.6 + 1e-9);
});
