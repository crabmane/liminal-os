import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';
import { createWorld } from '../src/ui/city/world.mjs';
import { settle } from '../src/ui/city/walk.mjs';
import { monorailLanding, streetSpotAt } from '../src/ui/city/street-stop.mjs';
const seed = city.DEFAULT_SEED, edits = city.emptyEdits();

test('Creative transfer landing is clear and closer to the lift than a competing generated door', () => {
  const world = createWorld(); world.set({ seed, edits });
  const via = city.monorailStop(seed, edits, 3);
  const old = settle(world, via.door.x, via.door.z + 1.5);
  assert.ok(world.door(...old).distance < streetSpotAt(world, seed, edits, ...old).distance, 'old landing prompts the neighboring door');
  const place = monorailLanding(world, world, seed, edits, via);
  assert.notDeepEqual(place, old);
  assert.equal(world.solid(...place), null);
  const spot = streetSpotAt(world, seed, edits, ...place), door = world.door(...place);
  assert.equal(spot.id, via.id);
  assert.ok(!door || spot.distance < door.distance);
});

test('landing keeps a working old position or finds an interaction point at generated east and west stops', () => {
  const world = createWorld(); world.set({ seed, edits });
  for (let grid = -16; grid <= 16; grid++) {
    const stop = city.monorailStop(seed, edits, grid);
    const place = monorailLanding(world, world, seed, edits, stop);
    const spot = streetSpotAt(world, seed, edits, ...place), door = world.door(...place);
    assert.equal(world.solid(...place), null, stop.id);
    assert.equal(spot?.id, stop.id, stop.id);
    assert.ok(!door || spot.distance < door.distance, stop.id);
  }
  const agent = city.monorailStop(seed, edits, 0);
  assert.deepEqual(monorailLanding(world, world, seed, edits, agent), [agent.door.x, agent.door.z + 1.5]);
});

test('blocked approaches keep collision-aware fallback instead of forcing a nearer interaction', () => {
  const world = createWorld(); world.set({ seed, edits });
  const stop = city.monorailStop(seed, edits, 3);
  // Mimic owner objects occupying the approaches while retaining real street collision.
  const ground = { solid: (x, z, r) => Math.hypot(x - stop.door.x, z - stop.door.z) < 4 ? true : world.solid(x, z, r) };
  const place = monorailLanding(world, ground, seed, edits, stop);
  assert.deepEqual(place, settle(ground, stop.door.x, stop.door.z + 1.5));
  assert.ok(!ground.solid(...place));
  assert.notEqual(streetSpotAt(world, seed, edits, ...place)?.id, stop.id);
});
