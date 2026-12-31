import test from 'node:test';
import assert from 'node:assert/strict';
import { maintenancePanel } from '../src/ui/maintenance-panel.mjs';

class Element {
  constructor(tag, value, attrs) {
    this.tag = tag; this.textContent = value ?? ''; this.attrs = attrs; this.children = [];
    this.style = {}; this.isConnected = true;
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) {
    for (const child of this.children) child.detach();
    this.children = children;
  }
  detach() { this.isConnected = false; for (const child of this.children) child.detach(); }
  focus() {}
  find(fn) { return fn(this) ? this : this.children.map(child => child.find(fn)).find(Boolean); }
}

test('Maintenance previews inert text before opening the native save; closes and detached previews do not save', async () => {
  const node = (tag, value, attrs) => new Element(tag, value, attrs);
  const group = (...children) => { const n = node('div'); n.append(...children); return n; };
  const calls = [], digest = '1'.repeat(64), body = '<img src=bad>\nreport';
  const section = await maintenancePanel({
    node, row: group, box: group, text: v => node('p', v),
    button: (label, click) => Object.assign(node('button', label), { click }),
    say: () => {}, act: fn => fn(),
    call: async (...args) => {
      calls.push(args);
      if (args[0] === 'healthState') return { history: [] };
      if (args[0] === 'healthReportPreview') return { text: body, digest };
      return { bytes: body.length };
    },
  });
  const get = label => section.find(e => e.tag === 'button' && e.textContent === label);
  assert.equal(get('Save this report…'), undefined);
  await get('Preview diagnostic report').click();
  const pre = section.find(e => e.tag === 'pre');
  assert.equal(pre.textContent, body);
  assert.equal(pre.children.length, 0);
  assert.deepEqual(calls, [['healthState'], ['healthReportPreview']]);
  const stale = get('Save this report…');
  get('Close report preview').click();
  await stale.click();
  assert.equal(calls.length, 2);
  await get('Preview diagnostic report').click();
  await get('Save this report…').click();
  assert.deepEqual(calls.slice(2), [['healthReportPreview'], ['healthReport', digest]]);
  assert.equal(get('Save this report…'), undefined);
});
