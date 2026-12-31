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

test('one-change monorail planning offers two selectable monotonic legs, not an unavailable direct ride', () => {
  const edits = { ...city.emptyEdits(), districts: { outer_8_1: { name: 'Transfer Yard' } } };
  for (const [a, b, via, direction] of [[5, 10, 8, 'east'], [-5, -10, -8, 'west'], [0, 6, 3, 'east'], [3995, 4000, 3998, 'east'], [-3995, -4000, -3998, 'west']]) {
    const from = stop(a, edits), to = stop(b, edits);
    const route = city.routeTo(SEED, edits, at(from), building(to));
    assert.equal(route.best, 'monorail-transfer');
    assert.equal(route.monorail, null);
    const transfer = route.monorailTransfer;
    assert.deepEqual([transfer.from.grid, transfer.via.grid, transfer.to.grid], [a, via, b]);
    const firstMenu = city.monorailStops(SEED, edits, a);
    assert.ok(!firstMenu.some(s => s.grid === b));
    assert.ok(firstMenu.some(s => s.grid === via));
    assert.ok(city.monorailStops(SEED, edits, via).some(s => s.grid === b));
    assert.equal(transfer.rideMinutes, Math.round((3 + Math.abs(to.x - from.x) / 13 / 60) * 10) / 10);
    assert.match(route.words, /^By monorail with one change:/);
    assert.ok(route.words.includes('Board again at its lift'));
    assert.ok(route.words.includes('stops ' + direction));
    if (via === 8) assert.ok(route.words.includes('Transfer Yard'));
    assert.deepEqual(city.routeTo(SEED, edits, at(from), building(to)), route);
  }
});

test('one-change planning refuses impossible legs, preserves direct routes and prefers faster alternatives', () => {
  for (const [a,b] of [[5,12],[-5,-12],[3990,4000],[-3990,-4000]]) {
    const route = city.routeTo(SEED, null, at(stop(a)), building(stop(b)));
    assert.equal(route.monorail, null);
    assert.equal(route.monorailTransfer, null);
    assert.notEqual(route.best, 'monorail-transfer');
  }
  // The real menu deliberately includes finite core stops even from remote stations.
  const direct = city.routeTo(SEED, null, at(stop(10)), building(stop(5)));
  assert.equal(direct.best, 'monorail');
  assert.equal(direct.monorailTransfer, null);
  const from = { x: stop(5).x, z: stop(5).door.z + 900 };
  const to = { door: [stop(10).x, stop(10).door.z + 900] };
  const slower = city.routeTo(SEED, null, from, to);
  assert.ok(slower.monorailTransfer);
  assert.ok(slower.subway.minutes < slower.monorailTransfer.minutes);
  assert.notEqual(slower.best, 'monorail-transfer');
});

test('longer monorail journeys use only selectable monotonic rides, with a hard four-boarding bound', () => {
  const edits = { ...city.emptyEdits(), districts: { outer_6_1: { name: 'Second Exchange' } } };
  for (const [a, b, count] of [[0, 9, 3], [0, 12, 4], [5, 12, 3], [-5, -12, 3], [3990, 4000, 4], [-3990, -4000, 4]]) {
    const from = stop(a, edits), to = stop(b, edits), route = city.routeTo(SEED, edits, at(from), building(to));
    assert.equal(route.monorail, null);
    assert.equal(route.monorailTransfer, null);
    const plan = route.monorailMulti;
    assert.equal(plan.legs.length, count);
    assert.equal(plan.legs[0].from.grid, a);
    assert.equal(plan.legs.at(-1).to.grid, b);
    for (const [i, leg] of plan.legs.entries()) {
      if (i) assert.equal(leg.from.id, plan.legs[i-1].to.id);
      assert.equal(Math.sign(leg.to.grid - leg.from.grid), Math.sign(b - a));
      assert.ok(city.monorailStops(SEED, edits, leg.from.grid).some(s => s.id === leg.to.id));
    }
    assert.equal(plan.rideMinutes, Math.round((count * 1.5 + Math.abs(to.x - from.x) / 13 / 60) * 10) / 10);
    assert.deepEqual(city.routeTo(SEED, edits, at(from), building(to)), route);
    if (a === 0) {
      assert.equal(route.best, 'monorail-multi');
      assert.match(route.words, new RegExp('^By monorail with ' + (count - 1) + ' changes:'));
      assert.match(route.words, /Second Exchange/);
      assert.equal(route.words.match(/Board again at its lift/g).length, count - 1);
    }
  }
  for (const [a, b] of [[0,13], [5,18], [-5,-18]]) assert.equal(city.routeTo(SEED, null, at(stop(a)), building(stop(b))).monorailMulti, null);
});

test('longer monorail plans do not displace direct, one-change, or tied faster alternatives', () => {
  for (const b of [1,3,6]) assert.equal(city.routeTo(SEED, null, at(stop(0)), building(stop(b))).monorailMulti, null);
  const tied = city.routeTo(SEED, null, at(stop(0)), building(stop(10)));
  assert.equal(tied.monorailMulti.minutes, tied.subway.minutes);
  assert.equal(tied.best, 'subway');
  const distant = city.routeTo(SEED, null, { x: stop(5).x, z: stop(5).door.z + 900 }, { door: [stop(12).x, stop(12).door.z + 900] });
  assert.ok(distant.monorailMulti);
  assert.ok(distant.subway.minutes < distant.monorailMulti.minutes);
  assert.notEqual(distant.best, 'monorail-multi');
});
