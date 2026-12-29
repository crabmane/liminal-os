import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { commandPanel } from '../src/ui/command-panel.mjs';
import { chatPanel } from '../src/ui/chat-panel.mjs';
import { holdOf } from '../src/core/hold.mjs';
import harness from '../src/harness/desktop.js';
import temp from './tempdir.js';

test('in safe mode with dispatch on, Command Mode and crew chat name safe mode and never say dispatch is stopped', async (t) => {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML('<!doctype html><html><body></body></html>');
  Object.assign(globalThis, { window, document: window.document });
  const hub = new harness.HarnessHub({ safe: true }), root = temp.tempDir('hold-ui-');
  t.after(() => hub.closeAll());
  const api = hub.actions(() => ({ id: 'w', root, paused: false }));
  const node = (tag, value, attrs = {}) => { const e = document.createElement(tag); if (value != null) e.textContent = value; for (const [k, v] of Object.entries(attrs)) if (typeof v === 'boolean') e[k] = v; else if (v != null) e.setAttribute(k, v); return e; };
  const wrap = (tag) => (...items) => { const e = node(tag); e.append(...items); return e; };
  const ctx = { call: async (name, ...args) => (name === 'crewChatLog' ? [] : api[name](...args)), act: async () => {}, say() {}, open() {}, paused: true, hold: holdOf({ safe: true, stopped: false }),
    node, button: (label) => node('button', label), row: wrap('div'), box: wrap('div'), text: (v) => node('p', v), projectId: 'p1', crew: [{ id: 'c1', label: 'Ada', role: 'Builder' }] };
  for (const panel of [commandPanel, chatPanel]) {
    const words = (await panel(ctx)).textContent;
    assert.match(words, /Safe mode holds agents until the app is restarted\./);
    assert.doesNotMatch(words, /Dispatch is stopped|resume/i);
  }
});
