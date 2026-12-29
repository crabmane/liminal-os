import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HarnessHub } from '../src/harness/desktop.js';
import { awaitPassedCheck } from './check-fixture.mjs';

test('sequential fixture checks await persisted successful receipts before reserving slow checks', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-check-fixture-'));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); fs.rmSync(root, { recursive: true, force: true }); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const project = api.harnessProjectCreate({ name: 'Check fixture' });
  const dev = hub.worlds.get('w').harness.dev;
  hub.resume('w');
  const check = dev.saveCheck(null, { projectId: project.id, name: 'check', program: 'node', args: ['-e', 'setTimeout(()=>{},350)'], timeoutSeconds: 60, ask: true });
  for (let i = 0; i < 4; i++) {
    const { id } = api.harnessCheckRun(check.id);
    assert.equal(api.harnessCheckRunDetail(id).status, 'running');
    await awaitPassedCheck(api, id);
    assert.equal(dev.live.size, 0);
  }
  const slow = dev.saveCheck(null, { projectId: project.id, name: 'slow', program: 'node', args: ['-e', 'setTimeout(()=>{},60000)'], timeoutSeconds: 60, ask: true });
  const ids = Array.from({ length: 4 }, () => api.harnessCheckRun(slow.id).id);
  assert.throws(() => api.harnessCheckRun(slow.id), /4 checks are already running/);
  for (const id of ids) api.harnessCheckCancel(id);
  const deadline = performance.now() + 10000;
  while (dev.live.size && performance.now() < deadline) await new Promise(r => setTimeout(r, 10));
  assert.equal(dev.live.size, 0);
});
