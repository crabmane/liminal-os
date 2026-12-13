import test from 'node:test';
import assert from 'node:assert/strict';
import { mixFor, LAYERS } from '../src/renderer/audio.js';

test('muted or zero volume means silence', () => {
  for (const z of ['NITE MART — AISLES', 'BACK ROOM', 'FORECOURT', 'PROJECT ROW']) {
    assert.ok(LAYERS.every((l) => mixFor(z, { enabled: false, volume: 100 })[l] === 0));
    assert.ok(LAYERS.every((l) => mixFor(z, { enabled: true, volume: 0 })[l] === 0));
  }
});

test('each zone has its own character and nothing gets loud', () => {
  const on = { enabled: true, volume: 100 };
  const store = mixFor('NITE MART — AISLES', on), back = mixFor('BACK ROOM', on), out = mixFor('FORECOURT', on);
  assert.ok(store.hum > out.hum && store.vent > out.vent, 'the store hums and ventilates');
  assert.ok(out.rain > store.rain && out.traffic > store.traffic, 'outside has rain and traffic');
  assert.ok(back.lamp > store.lamp, 'the back-room lamp buzzes there');
  for (const m of [store, back, out]) for (const l of LAYERS) assert.ok(m[l] <= 0.12, `${l} stays quiet`);
  assert.deepEqual(mixFor('SOMEWHERE NEW', on), mixFor('FORECOURT', on));
  assert.equal(mixFor('FORECOURT', { enabled: true, volume: 50 }).rain, out.rain / 2);
});
