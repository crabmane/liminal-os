import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createArrival } from '../src/ui/cinematic.mjs';

const idle = () => new Promise(resolve => setImmediate(resolve));
test('first arrival and orientation isolate workspace, save reviewed progress and resume real station', async () => {
  const { document, window } = parseHTML('<html><body><section id="cinematic-overlay" hidden><h1 data-cinematic-title></h1><p data-cinematic-copy></p><p data-cinematic-status></p><div data-cinematic-actions></div></section><header class="mast"></header><main class="station"><button id="mall-map">Map</button></main><footer class="hud" inert></footer></body></html>');
  const previous = globalThis.document;
  globalThis.document = document;
  try {
    const overlay = document.querySelector('#cinematic-overlay');
    const prefs = { opening:true, openingSeen:false, tutorial:true, tutorialChapter:0, shortened:true };
    const opened = [], writes = [];
    const arrival = createArrival({
      call: async (name, change) => {
        if (name === 'cinematicGet') return { ...prefs };
        assert.equal(name, 'cinematicSet'); writes.push(change); Object.assign(prefs, change); return { ...prefs };
      },
      summary: () => ({ worldId:'fixture', crew:[], projects:[], jobs:[] }),
      openPanel: name => opened.push(name), say: () => {},
    });
    const find = name => [...overlay.querySelectorAll('button')].find(b => b.textContent === name);
    const start = arrival.start();
    await idle();
    assert.equal(arrival.active(), true);
    assert.equal(document.querySelector('main').hasAttribute('inert'), true);
    find('Skip arrival').click();
    await start; await idle();
    assert.equal(overlay.dataset.mode, 'tutorial');
    assert.deepEqual(writes, [{ openingSeen:true }]);
    find('Validate objective').click(); await idle();
    assert.equal(prefs.tutorialChapter, 1);
    find('Validate objective').click(); await idle();
    assert.equal(prefs.tutorialChapter, 1, 'missing roster is not completed');
    find('Open relevant station').click();
    assert.equal(arrival.active(), false);
    assert.equal(document.querySelector('main').hasAttribute('inert'), false);
    assert.equal(document.querySelector('footer').hasAttribute('inert'), true, 'preexisting inert kept');
    assert.deepEqual(opened, ['hr']);
    await arrival.tutorial();
    assert.match(overlay.querySelector('h1').textContent, /2\/8/);
    find('Skip orientation').click();
    await arrival.start();
    assert.equal(arrival.active(), false);
    assert.equal(prefs.tutorialCompleted, undefined);
    // Escape from arrival is a true dismissal, not an unrecorded overlay hide.
    prefs.openingSeen = false;
    const restarted = arrival.start(); await idle();
    const escape = new window.Event('keydown', { bubbles:true, cancelable:true });
    Object.defineProperty(escape, 'key', { value:'Escape' });
    overlay.dispatchEvent(escape); await restarted; await idle();
    assert.equal(prefs.openingSeen, true);
    assert.equal(arrival.active(), false);
  } finally { globalThis.document = previous; }
});
