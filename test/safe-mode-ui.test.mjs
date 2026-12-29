import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

test('in safe mode the header shows the saved dispatch state, and Stop All still works', async (t) => {
  keepGlobals(t, 'window', 'document', 'setInterval');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  window.requestAnimationFrame = () => 1;
  window.cancelAnimationFrame = () => {};
  globalThis.setInterval = () => ({ unref() {} });
  let saved = false;
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'pause') { saved = args[0]; return true; }
      if (name === 'summary') return { worldId: 'w', worldLabel: 'W', projects: [], receipts: [], jobs: [], events: [], safe: true, paused: true, stopped: saved };
      if (name === 'cinematicGet') return { opening: false };
      throw Error('unexpected ' + name);
    },
    onUpdate: () => {},
    onHarness: () => {},
  };
  await import('../src/ui/app.mjs?safe');
  const hud = () => document.getElementById('hud-dispatch').textContent, stop = document.getElementById('stop');
  const until = async (ok) => { for (let i = 0; i < 600 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(ok()); };
  await until(() => hud() === 'HELD BY SAFE MODE');
  assert.equal(stop.textContent, 'Stop All');
  assert.equal(stop.disabled, false);
  stop.click();
  await until(() => hud() === 'DISPATCH STOPPED');
  assert.equal(saved, true);
  assert.equal(stop.disabled, true);
});
