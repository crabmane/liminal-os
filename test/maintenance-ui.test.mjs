import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { maintenancePanel } from '../src/ui/maintenance-panel.mjs';
import { useDocument } from './dom.mjs';

test('the Maintenance page says states in words and repairs only after a confirm step', async (t) => {
  const { document } = parseHTML('<main></main>');
  useDocument(t, document);
  const node = (tag, value, attrs = {}) => { const e = document.createElement(tag); if (value != null) e.textContent = value; for (const [k, v] of Object.entries(attrs)) if (v) e.setAttribute(k, v); return e; };
  const calls = [];
  const view = { history: [], repairs: { 'rebuild-search': 'What it will do.' },
    last: { at: 0, overall: 'bad', checks: [{ id: 'databases', label: 'Databases', state: 'bad', line: 'One failed.', repair: 'rebuild-search' }] } };
  let pending;
  const ctx = { node, text: (v) => node('p', v), say: () => {}, box: (...c) => { const d = node('div'); d.append(...c); return d; },
    row: (...c) => { const d = node('div'); d.append(...c); return d; },
    button: (label, fn) => { const b = node('button', label); b.onclick = fn; return b; },
    act: (fn) => { pending = fn(); }, call: async (name, ...args) => { calls.push([name, ...args]); return name === 'healthState' ? view : { done: 'ok' }; } };
  const press = async (section, label) => { [...section.querySelectorAll('button')].find((b) => b.textContent === label).onclick(); await pending; };
  let section = await maintenancePanel(ctx);
  assert.match(section.textContent, /Databases: ✕ Bad/);
  await press(section, 'Rebuild memory search…');
  assert.ok(!calls.some(([n]) => n === 'healthRepair'), 'one press repairs nothing');
  section = await maintenancePanel(ctx);
  assert.match(section.textContent, /What it will do\./);
  await press(section, 'Confirm: Rebuild memory search');
  assert.deepEqual(calls.find(([n]) => n === 'healthRepair'), ['healthRepair', 'rebuild-search', true]);
  await press(await maintenancePanel(ctx), 'Check again');
  assert.deepEqual(calls.at(-1), ['healthRun']);
});
