import test from 'node:test';
import assert from 'node:assert/strict';
import * as city from '../src/core/city/index.mjs';

const SEED = city.DEFAULT_SEED;
const stop = (dx, edits = null) => city.monorailStop(SEED, edits, dx);
const at = (s) => ({ x: s.door.x, z: s.door.z });
const building = (s) => ({ door: [s.door.x, s.door.z] });

test('the planner ranks a real selectable monorail ride against walk and subway estimates', () => {
  const a = stop(0), b = stop(3);
  for (const [from, to, direction] of [[a, b, 'east'], [b, a, 'west']]) {
    const route = city.routeTo(SEED, null, at(from), building(to));
    assert.equal(route.best, 'monorail');
    assert.deepEqual([route.monorail.from.id, route.monorail.to.id], [from.id, to.id]);
    assert.ok(route.monorail.minutes < route.feet.minutes && route.monorail.minutes < route.subway.minutes);
    assert.equal(route.monorail.rideMinutes, 2.2);
    assert.match(route.words, new RegExp('3 stops ' + direction));
    assert.ok(city.monorailStops(SEED, null, from.grid).some(s => s.id === to.id));
    assert.deepEqual(city.routeTo(SEED, null, at(from), building(to)), route);
  }
});

test('walking and subway remain preferable on the appropriate routes', () => {
  const a = stop(1);
  const close = city.routeTo(SEED, null, at(a), building(a));
  assert.equal(close.best, 'feet');
  assert.equal(close.monorail, null);
  const named = city.directory(SEED, null);
  const from = named.find(b => b.districtId === 'forgotten');
  const to = named.find(b => b.districtId === 'technology');
  const route = city.routeTo(SEED, null, { x: from.door[0], z: from.door[1] }, to);
  assert.equal(route.best, 'subway');
  assert.match(route.words, /^By subway:/);
});

test('outer lift names are real saved names and unoffered direct stops are never suggested', () => {
  const edits = { ...city.emptyEdits(), districts: { outer_5_1: { name: 'Harbour' }, outer_6_1: { name: 'West Yard' } } };
  const a = stop(5, edits), b = stop(8, edits), c = stop(12, edits);
  const route = city.routeTo(SEED, edits, at(a), building(b));
  assert.equal(route.best, 'monorail');
  assert.equal(route.monorail.from.name, 'Harbour');
  assert.match(route.words, /Harbour stop/);
  assert.equal(city.routeTo(SEED, edits, at(a), building(c)).monorail, null);
  const farCore = city.routeTo(SEED, edits, at(a), building(stop(0)));
  assert.ok(farCore.monorail);
  assert.ok(city.monorailStops(SEED, edits, a.grid).some(s => s.id === farCore.monorail.to.id));
});

test('edge stops stay bounded, no null menu rows, and the planner uses the nearest actual lift', () => {
  for (const dx of [-4000, 4000]) {
    const list = city.monorailStops(SEED, null, dx);
    assert.ok(list.length > 0 && list.every(s => s && Math.abs(s.grid) <= 4000));
    const a = stop(dx), b = stop(dx > 0 ? dx - 3 : dx + 3);
    assert.equal(city.routeTo(SEED, null, at(a), building(b)).monorail.to.id, b.id);
  }
  // Stop centers are offset from district centers. Just past the grid boundary on the
  // west side of the midpoint, the closest lift is still the previous one.
  const a = stop(0), b = stop(1), x = (a.x + b.x) / 2 - 1;
  const c = stop(3);
  assert.equal(city.routeTo(SEED, null, { x, z: a.door.z }, building(c)).monorail.from.id, a.id);
});

test('rounded travel-time ties preserve the existing walking then subway preference', () => {
  const from = stop(0).door, named = city.directory(SEED, null);
  const route = (id) => city.routeTo(SEED, null, from, named.find(b => b.id === id));
  const walk = route('central.user-settings');
  assert.equal(walk.feet.minutes, walk.subway.minutes);
  assert.equal(walk.feet.minutes, walk.monorail.minutes);
  assert.equal(walk.best, 'feet');
  const subway = route('enterprise.customer-service');
  assert.ok(subway.feet.minutes > subway.subway.minutes);
  assert.equal(subway.subway.minutes, subway.monorail.minutes);
  assert.equal(subway.best, 'subway');
});
