'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { Harness } = require('../src/harness');
const { WorkerNode, join } = require('../src/harness/worker');
const { removeLater } = require('./tempdir');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const close = server => new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
async function fixture(t, enrolled = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-relay-restart-'));
  removeLater(dir);
  const h = new Harness(dir);
  t.after(() => { if (h.db.isOpen) h.close(); });
  const link = await h.workers.listen({ host: '127.0.0.1', port: 0 });
  let workerDir = null;
  if (enrolled) {
    workerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-relay-worker-'));
    removeLater(workerDir);
    await join(h.workers.enroll().code, { dir: workerDir, name: 'previous-worker' });
  }
  await h.workers.unlisten({ forget: false });
  const held = net.createServer();
  await new Promise((resolve, reject) => held.once('error', reject).listen(link.port, '127.0.0.1', resolve));
  t.after(async () => { if (held.listening) await close(held); });
  return { h, held, port: link.port, workerDir };
}

test('a saved worker link resumes at the same port after a brief bind conflict', async t => {
  const { h, held, port } = await fixture(t);
  const restoring = h.workers.resume();
  await sleep(120);
  assert.equal(h.workers.status().listening, false);
  await close(held);
  assert.equal(await restoring, null);
  assert.equal(h.workers.status().port, port);
  assert.deepEqual(h.workers.saved(), { host: '127.0.0.1', port });
});

test('a permanent conflict fails boundedly and preserves the saved address instead of selecting another port', async t => {
  const { h, held, port } = await fixture(t);
  const started = Date.now();
  const error = await h.workers.resume();
  assert.match(error, /already in use/);
  assert.ok(Date.now() - started >= 1000 && Date.now() - started < 10000);
  assert.equal(h.workers.status().listening, false);
  assert.equal(held.listening, true);
  assert.deepEqual(h.workers.saved(), { host: '127.0.0.1', port });
});

test('turning off a saved link during its retries prevents any later reopening', async t => {
  const { h, held, port } = await fixture(t);
  const restoring = h.workers.resume();
  await sleep(120);
  await h.workers.unlisten();
  await close(held);
  assert.equal(await restoring, null);
  await sleep(110);
  assert.equal(h.workers.status().listening, false);
  assert.equal(h.workers.saved(), null);
  const other = net.createServer();
  await new Promise((resolve, reject) => other.once('error', reject).listen(port, '127.0.0.1', resolve));
  await close(other);
});

test('an owner-selected new port supersedes startup retries rather than restoring the previous port', async t => {
  const { h, held, port } = await fixture(t);
  const restoring = h.workers.resume();
  await sleep(120);
  const other = await h.workers.listen({ host: '127.0.0.1', port: 0 });
  assert.notEqual(other.port, port);
  await close(held);
  assert.equal(await restoring, null);
  assert.equal(h.workers.status().port, other.port);
  assert.deepEqual(h.workers.saved(), { host: '127.0.0.1', port: other.port });
});

test('closing during retries prevents a later bind or a read from a closed database', async t => {
  const { h, held, port } = await fixture(t);
  const restoring = h.workers.resume();
  await sleep(120);
  h.close();
  await close(held);
  assert.equal(await restoring, null);
  const other = net.createServer();
  await new Promise((resolve, reject) => other.once('error', reject).listen(port, '127.0.0.1', resolve));
  await close(other);
});


test('an already enrolled worker authenticates after the saved link recovers without a new join', async t => {
  const { h, held, port, workerDir } = await fixture(t, true);
  const worker = new WorkerNode({ dir: workerDir, discover: async () => ({ needs: ['model:scripted'], models: [] }), backoffMs: 20 });
  t.after(() => worker.stop());
  const restoring = h.workers.resume();
  await sleep(120);
  await close(held);
  assert.equal(await restoring, null);
  worker.start();
  const deadline = Date.now() + 5000;
  while (!h.workers.list().some(w => w.name === 'previous-worker' && w.online) && Date.now() < deadline) await sleep(20);
  assert.equal(h.workers.status().port, port);
  assert.equal(h.workers.status().online, 1);
  assert.equal(h.workers.list().length, 1);
  assert.equal(h.workers.list()[0].name, 'previous-worker');
  worker.stop();
});

test('concurrent restore calls share one listener and a turn-off before bind completion cancels both', async t => {
  const { h, held, port } = await fixture(t);
  const first = h.workers.resume();
  const second = h.workers.resume();
  await h.workers.unlisten();
  await close(held);
  assert.deepEqual(await Promise.all([first, second]), [null, null]);
  assert.equal(h.workers.status().listening, false);
  assert.equal(h.workers.saved(), null);
  const other = net.createServer();
  await new Promise((resolve, reject) => other.once('error', reject).listen(port, '127.0.0.1', resolve));
  await close(other);
});

test('a damaged saved port does not silently open another port', async t => {
  const { h } = await fixture(t);
  h.run("UPDATE settings SET value=? WHERE key='workers.listen'", JSON.stringify({ host: '127.0.0.1', port: 0 }));
  assert.match(await h.workers.resume(), /saved worker link port is invalid/);
  assert.equal(h.workers.status().listening, false);
  assert.equal(h.workers.saved().port, 0);
});
