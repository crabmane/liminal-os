import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { useDocument } from './dom.mjs';
import display from '../src/core/display.js';
import { applyDisplay } from '../src/ui/comfort.mjs';
import { drawMap, ROOMS, still } from '../src/ui/map.mjs';
import { drawColony } from '../src/ui/colony-map.mjs';

test('low power is a launch choice, even across saves and full display updates', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-pi-display-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const saved = display.save(dir, { motion: 'full', effects: 'balanced', lighting: 'day', scale: 125, gpu: 'off' });
  const active = display.forSession(saved, true);
  assert.deepEqual(active, { ...saved, motion: 'reduce', effects: 'low', lighting: 'night', lowPower: true });
  assert.equal(saved.effects, 'balanced');
  const update = { ...active, idleMinutes: 10, desktopPins: ['hr'] };
  display.save(dir, display.merge(saved, update, true));
  const next = display.load(dir);
  assert.deepEqual(display.forSession(next, false), { ...saved, idleMinutes: 10, desktopPins: ['hr'] });
  assert.equal(display.forSession(next, true).lighting, 'night');
  assert.equal(display.merge(next, { lowPower: true }).lowPower, undefined);
});

test('low power avoids building hidden SVG layers without dropping map controls', t => {
  const { document, Event } = parseHTML('<html><body></body></html>');
  useDocument(t, document);
  t.after(() => applyDisplay(display.normalize()));
  function draw(power) {
    applyDisplay(display.forSession(display.normalize({ motion: 'full' }), power));
    const colony = document.createElement('svg'), local = document.createElement('svg'), clicks = [];
    drawColony(colony, { onDistrict: id => clicks.push(id) });
    drawMap(local, ROOMS.atrium.at, 'atrium', {}, (_, room) => clicks.push(room));
    assert.equal(colony.querySelectorAll('.district').length, 12);
    assert.equal(local.querySelectorAll('[data-tile]').length, 144);
    colony.querySelector('.district[data-district="archive"]').dispatchEvent(new Event('click'));
    local.querySelector('[data-tile="11:8"]').dispatchEvent(new Event('click'));
    assert.deepEqual(clicks, ['archive', 'passage']);
    for (const name of ['night-light','dust-motes','floor-glint']) {
      assert.equal(!!local.querySelector('[data-scenery="' + name + '"]'), !power);
    }
    for (const name of ['stars','clouds']) {
      assert.equal(!!colony.querySelector('[data-colony="' + name + '"]'), !power);
    }
    assert.equal(still(), power);
    return [colony, local].map(map => map.querySelectorAll('*').length);
  }
  const normal = draw(false), reduced = draw(true);
  t.diagnostic(JSON.stringify({ normal, reduced }));
  assert.ok(reduced.every((count, i) => count < normal[i]));
});
