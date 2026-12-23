'use strict';
// The identity card: who is on staff, written out so another edition can take a traveler in by
// hand. It says who an agent is and nothing about what the agent may use, has done or remembers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main } = require('../src/harness/cli');
const { IDENTITY_FORMAT } = require('../src/harness');
const { HarnessHub } = require('../src/harness/desktop');
const { removeLater } = require('./tempdir');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function world(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-identity-'));
  removeLater(root);
  const hub = new HarnessHub();
  t.after(() => hub.closeAll());
  const api = hub.actions(() => ({ id: 'a', root, paused: true }));
  const { harness: h } = hub.open('a', root, { paused: true });
  return { root, api, h };
}
async function cli(...args) {
  const lines = [];
  const code = await main(args, l => lines.push(String(l)));
  return { code, text: lines.join('\n') };
}

test('the card names who is on staff, in hiring order, with exactly three facts each', t => {
  const { api, h } = world(t);
  assert.throws(() => h.identityCard(), /no agent on staff/);
  const atlas = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const ren = api.harnessHire({ leadId: atlas.id, name: 'Ren', profession: 'Oracle' });
  const before = h.events.list({ limit: 500 }).length;
  const card = h.identityCard();
  assert.deepEqual(Object.keys(card), ['format', 'edition', 'exportedAt', 'identities']);
  assert.equal(card.format, IDENTITY_FORMAT);
  assert.equal(card.format, 'liminal-identity/1');
  assert.equal(card.edition, 'electron');
  assert.equal(new Date(card.exportedAt).toISOString(), card.exportedAt);
  assert.deepEqual(card.identities, [
    { id: atlas.id, name: 'Atlas', profession: 'Architect' },
    { id: ren.id, name: 'Ren', profession: h.agent(ren.id).profession },
  ]);
  for (const row of card.identities) assert.match(row.id, UUID);
  assert.deepEqual(h.identityCard(ren.id).identities.map(r => r.id), [ren.id]);
  assert.equal(h.events.list({ limit: 500 }).length, before, 'making a card records nothing');
});

test('a fired agent is not on the card and cannot be exported alone', t => {
  const { api, h } = world(t);
  const atlas = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  const ren = api.harnessHire({ leadId: atlas.id, name: 'Ren', profession: 'Oracle' });
  api.harnessFire(api.harnessReviewFiring(ren.id));
  assert.deepEqual(h.identityCard().identities.map(r => r.name), ['Atlas']);
  assert.throws(() => h.identityCard(ren.id));
});

test('the card carries no provider, endpoint, key name or model', t => {
  const { h } = world(t);
  // Set up the way the command line does: the window refuses endpoints and key variables.
  h.createAgent({ name: 'Wire', profession: 'Engineer',
    provider: { kind: 'openai-compatible', endpoint: 'http://127.0.0.1:9/v1', model: 'sentinel-model', keyEnv: 'SENTINEL_KEY_NAME' } });
  const text = JSON.stringify(h.identityCard());
  for (const word of ['openai', '127.0.0.1', 'sentinel-model', 'SENTINEL_KEY_NAME', 'provider', 'avatar', 'lead'])
    assert.equal(text.includes(word), false, word);
});

test('agent export writes a private file once and refuses to write over it', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-identity-cli-'));
  removeLater(dir);
  const worldDir = path.join(dir, 'world'), script = path.join(dir, 'turns.json'), out = path.join(dir, 'crew.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Hello.' }]));
  await assert.rejects(cli('agent', 'export', '--dir', worldDir, '--out', out), /no agent on staff/);
  assert.equal(fs.existsSync(out), false);
  for (const name of ['Ada', 'Bo Li'])
    assert.equal((await cli('agent', 'add', '--dir', worldDir, '--name', name, '--provider', 'scripted', '--script', script)).code, 0);
  await assert.rejects(cli('agent', 'export', '--dir', worldDir), /agent export --out F/);
  const done = await cli('agent', 'export', '--dir', worldDir, '--out', out);
  assert.equal(done.code, 0);
  assert.match(done.text, /^Exported 2 identities to .*crew\.json\. Identity only: no provider, permissions, memory or task history\.$/);
  const card = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(card.identities.map(r => [r.name, r.profession]), [['Ada', 'Engineer'], ['Bo Li', 'Engineer']]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(out).mode & 0o777, 0o600);
  const listed = (await cli('agent', 'list', '--dir', worldDir)).text.split('\n').map(l => l.split('  ')[0]);
  assert.deepEqual(card.identities.map(r => r.id), listed);
  const bytes = fs.readFileSync(out);
  await assert.rejects(cli('agent', 'export', '--dir', worldDir, '--out', out), /already exists; choose a new file name/);
  assert.deepEqual(fs.readFileSync(out), bytes);
  const one = path.join(dir, 'one.json');
  assert.match((await cli('agent', 'export', '--dir', worldDir, '--agent', 'bo li', '--out', one)).text, /^Exported 1 identity to /);
  assert.deepEqual(JSON.parse(fs.readFileSync(one, 'utf8')).identities.map(r => r.name), ['Bo Li']);
  await assert.rejects(cli('agent', 'export', '--dir', worldDir, '--agent', 'nobody', '--out', path.join(dir, 'x.json')), /No agent named "nobody"/);
});
