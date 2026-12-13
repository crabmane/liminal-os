const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanProjects, MAX_PROJECTS } = require('../src/main/projects');

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-test-'));
}

test('lists folders only, skips hidden and node_modules, newest first', () => {
  const root = tmpRoot();
  for (const d of ['old', 'new', '.hidden', 'node_modules']) fs.mkdirSync(path.join(root, d));
  fs.writeFileSync(path.join(root, 'file.txt'), 'x');
  const now = Date.now();
  fs.utimesSync(path.join(root, 'old'), new Date(now - 30 * 86400000), new Date(now - 30 * 86400000));
  const list = scanProjects(root, now);
  assert.deepEqual(list.map((p) => p.name), ['new', 'old']);
  assert.equal(list[0].active, true);
  assert.equal(list[1].active, false);
  fs.rmSync(root, { recursive: true });
});

test('caps the number of storefronts', () => {
  const root = tmpRoot();
  for (let i = 0; i < MAX_PROJECTS + 3; i++) fs.mkdirSync(path.join(root, `p${i}`));
  assert.equal(scanProjects(root).length, MAX_PROJECTS);
  fs.rmSync(root, { recursive: true });
});

test('missing root throws so the shell can report it', () => {
  assert.throws(() => scanProjects(path.join(os.tmpdir(), 'does-not-exist-liminal')));
});
