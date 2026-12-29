import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { securityPanel } from '../src/ui/security-panel.mjs';
import { useDocument } from './dom.mjs';

const require = createRequire(import.meta.url);
const { Harness } = require('../src/harness');
const { securityApi } = require('../src/desktop/security-api.js');
const { createNetLog, to } = require('../src/core/net-log.js');
const { tempDir } = require('./tempdir.js');

test('a planted key is found by file and line, its value is nowhere on the page, and a row only narrows', async (t) => {
  const root = fs.realpathSync(tempDir('security-ui-')), harness = new Harness(path.join(root, 'harness'));
  t.after(() => { to(null); harness.close(); });
  const project = harness.createProject({ name: 'Atlas' }), key = 'sk-' + 'Q7'.repeat(24);
  fs.writeFileSync(path.join(project.workspace, 'config.js'), `// settings\nconst apiKey = "${key}";\n`);
  const agent = harness.createAgent({ name: 'Kit', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  const api = securityApi({ world: () => ({ id: 'default', root, harness }), log: createNetLog({ dir: root }), confirm: async () => true, electron: '45.6.1' });
  const calls = [];

  const { document } = parseHTML('<main></main>');
  useDocument(t, document);
  const node = (tag, value, attrs = {}) => { const e = document.createElement(tag); if (value != null) e.textContent = value; for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, v === true ? '' : String(v)); return e; };
  const wrap = (...c) => { const d = node('div'); d.append(...c); return d; };
  let pending;
  const ctx = { node, text: (v) => node('p', v), box: wrap, row: wrap, say: () => {}, open: () => {},
    button: (label, fn) => { const b = node('button', label); b.onclick = fn; return b; },
    act: (fn) => { pending = fn(); return pending; },
    call: async (name, ...args) => { calls.push([name, ...args]); return api.actions[name] ? api.actions[name](...args) : true; } };
  const press = async (section, label) => { const b = [...section.querySelectorAll('button')].find((x) => x.textContent === label); assert.ok(b, label); b.onclick(); await pending; };

  let section = await securityPanel(ctx);
  await press(section, 'Scan for secrets');
  section = await securityPanel(ctx);
  assert.match(section.textContent, /config\.js line 2: a key/);
  assert.match(section.textContent, /found 1 possible secret/);
  assert.ok(!section.innerHTML.includes(key), 'the value is not on the page');
  assert.ok(!section.innerHTML.includes(key.slice(3, 20)));
  assert.match(section.textContent, /Claude Code’s own connections are made by that program and are not listed\./);
  assert.match(section.textContent, /api\.osv\.dev/);
  const labels = [...section.querySelectorAll('button')].map((b) => b.textContent);
  assert.equal(new Set(labels).size, labels.length, 'every button has a name of its own');
  await press(section, 'Suspend Kit');
  assert.equal(calls.at(-1)[0], 'harnessAutonomySuspend');
  assert.deepEqual([calls.at(-1)[1], calls.at(-1)[3]], [agent.id, true]);
});
