'use strict';
// A traveler made in the Godot edition, taken into an Electron world by hand under the ID they
// had there. The file says who they are and nothing else; everything they may use is chosen here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main } = require('../src/harness/cli');
const { readGodotCard, IDENTITY_FORMAT } = require('../src/harness');
const { TYPES } = require('../src/harness/events');
const { HarnessHub } = require('../src/harness/desktop');
const { removeLater } = require('./tempdir');

const ID = '0123abcd-4567-89ab-cdef-0123456789ab', OTHER = 'fedcba98-7654-3210-fedc-ba9876543210';
const AT = '2026-12-22T14:00:00.000Z';
const NOT = /^Error: Not a supported Godot crew file\.$/;
const card = (identities = [{ id: ID, name: 'Wren' }], more = {}) =>
  ({ format: IDENTITY_FORMAT, edition: 'godot', exportedAt: AT, identities, ...more });
const scripted = { kind: 'scripted', script: [{ say: 'Hello.' }] };

function world(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-adopt-'));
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
const counts = h => [h.all('SELECT id FROM agents').length, h.events.list({ limit: 1000 }).length];

test('a Godot crew file is read as who is in it and nothing else', () => {
  const two = card([{ id: ID, name: 'Wren' }, { id: OTHER, name: 'Sable Ito' }]);
  assert.deepEqual(readGodotCard(JSON.stringify(two)), { exportedAt: AT, identities: two.identities });
  assert.deepEqual(readGodotCard(JSON.stringify(two, null, 2)).identities.map(r => r.name), ['Wren', 'Sable Ito']);
  const sixteen = Array.from({ length: 16 }, (_, i) => ({ id: ID.slice(0, 34) + String(10 + i), name: 'T' + i }));
  assert.equal(readGodotCard(JSON.stringify(card(sixteen))).identities.length, 16);
  assert.equal(readGodotCard(JSON.stringify(card([{ id: ID, name: 'x'.repeat(64) }]))).identities[0].name.length, 64);
});

test('anything that is not exactly a Godot crew file is refused', () => {
  const row = (over, drop) => { const r = { id: ID, name: 'Wren', ...over }; if (drop) delete r[drop]; return r; };
  const bad = {
    'not text': 7,
    'empty': '',
    'not JSON': '{',
    'a list': '[]',
    'null': 'null',
    'a byte-order mark first': '\ufeff' + JSON.stringify(card()),
    'another format': JSON.stringify(card(undefined, { format: 'liminal-identity/2' })),
    'another edition': JSON.stringify(card(undefined, { edition: 'godot-3d' })),
    'no edition': JSON.stringify((({ edition, ...rest }) => rest)(card())),
    'an extra field': JSON.stringify(card(undefined, { grants: ['shell'] })),
    'a date without a time': JSON.stringify(card(undefined, { exportedAt: '2026-12-22' })),
    'a time that does not exist': JSON.stringify(card(undefined, { exportedAt: '2026-13-40T14:00:00.000Z' })),
    'a time that is not text': JSON.stringify(card(undefined, { exportedAt: 1 })),
    'no travelers': JSON.stringify(card([])),
    'travelers that are not a list': JSON.stringify(card({ 0: row() })),
    'seventeen travelers': JSON.stringify(card(Array.from({ length: 17 }, (_, i) => ({ id: ID.slice(0, 34) + String(10 + i), name: 'T' + i })))),
    'a traveler that is not an object': JSON.stringify(card(['Wren'])),
    'a traveler with a profession': JSON.stringify(card([row({ profession: 'Oracle' })])),
    'a traveler with a provider': JSON.stringify(card([row({ provider: { kind: 'claude-code' } })])),
    'a traveler without a name': JSON.stringify(card([row({}, 'name')])),
    'a traveler without an ID': JSON.stringify(card([row({}, 'id')])),
    'an ID in the Godot roster form': JSON.stringify(card([row({ id: 'crew-' + ID.replaceAll('-', '') })])),
    'an ID in capitals': JSON.stringify(card([row({ id: ID.toUpperCase() })])),
    'an ID one character short': JSON.stringify(card([row({ id: ID.slice(1) })])),
    'an ID with something after it': JSON.stringify(card([row({ id: ID + ' ' })])),
    'an ID that is a number': JSON.stringify(card([row({ id: 7 })])),
    'an empty name': JSON.stringify(card([row({ name: '' })])),
    'a name that is not text': JSON.stringify(card([row({ name: ['Wren'] })])),
    'a name of 65 characters': JSON.stringify(card([row({ name: 'x'.repeat(65) })])),
    'a name over 64 bytes': JSON.stringify(card([row({ name: 'é'.repeat(33) })])),
    'a name with a space before it': JSON.stringify(card([row({ name: ' Wren' })])),
    'a name with a space after it': JSON.stringify(card([row({ name: 'Wren ' })])),
    'a name over two lines': JSON.stringify(card([row({ name: 'Wren\nIto' })])),
    'a name with a tab': JSON.stringify(card([row({ name: 'Wren\tIto' })])),
    'a name with a text-direction mark': JSON.stringify(card([row({ name: 'Wren\u202eoracle' })])),
    'a name with an isolate mark': JSON.stringify(card([row({ name: 'Wren\u2066x' })])),
    'a name with a line separator': JSON.stringify(card([row({ name: 'Wren\u2028x' })])),
    'a name with a C1 control': JSON.stringify(card([row({ name: 'Wren\u0085x' })])),
    'a name with half a character': '{"format":"liminal-identity/1","edition":"godot","exportedAt":"' + AT + '","identities":[{"id":"' + ID + '","name":"Wren\\ud800"}]}',
    'the same ID twice': JSON.stringify(card([row(), row({ name: 'Sable' })])),
    'the same name twice': JSON.stringify(card([row(), row({ id: OTHER, name: 'WREN' })])),
    'more than 64 KiB': JSON.stringify(card()) + ' '.repeat(64 * 1024),
  };
  for (const [what, text] of Object.entries(bad)) assert.throws(() => readGodotCard(text), NOT, what);
  assert.throws(() => readGodotCard(JSON.stringify(card(undefined, { edition: 'electron' }))),
    /^Error: This crew file was written by the Electron edition\. Only a traveler made in the Godot edition can be taken in this way\.$/);
});

test('the traveler arrives under the same ID with what a new agent gets and nothing more', t => {
  const { h } = world(t);
  const local = h.createAgent({ name: 'Atlas', profession: 'Architect', provider: scripted });
  const before = h.events.list({ limit: 1000 }).length;
  const wren = h.adoptIdentity({ id: ID, name: 'Wren' }, { provider: scripted });
  assert.equal(wren.id, ID);
  assert.equal(wren.name, 'Wren');
  assert.equal(wren.profession, 'Engineer');
  const twin = h.createAgent({ name: 'Twin', provider: scripted });
  const shape = a => { const { id, name, createdAt, updatedAt, ...rest } = a; return rest; };
  assert.deepEqual(shape(wren), shape(twin), 'apart from who they are, the arrival is a newly added agent');
  assert.deepEqual(h.agents().map(a => a.name), ['Atlas', 'Wren', 'Twin']);
  const made = h.events.list({ limit: 1000 }).slice(before);
  assert.deepEqual(made.map(e => [e.type, e.agentId, e.data.origin]), [['agent.created', ID, 'godot'], ['agent.created', twin.id, undefined]]);
  assert.equal(Object.hasOwn(made[1].data, 'origin'), false, 'an agent made here carries no origin');
  assert.deepEqual(TYPES['agent.created'].origin, ['godot', undefined]);
  for (const table of ['tasks', 'memories', 'approvals', 'tool_calls', 'messages'])
    assert.equal(h.all(`SELECT * FROM ${table}`).length, 0, table);
  assert.equal(h.get('SELECT lead_id FROM agents WHERE id=?', ID).lead_id, null);
  const oracle = h.adoptIdentity({ id: OTHER, name: 'Sable Ito' }, { profession: 'Oracle', provider: scripted });
  assert.deepEqual([oracle.id, oracle.profession], [OTHER, 'Oracle']);
  assert.notEqual(local.id, ID);
});

test('an ID or a name this world already knows is refused and nothing is written', t => {
  const { api, h } = world(t);
  const atlas = api.harnessAgentCreate({ name: 'Atlas', profession: 'Architect', provider: { kind: 'scripted' } });
  h.adoptIdentity({ id: ID, name: 'Wren' }, { provider: scripted });
  let was = counts(h);
  const refused = (row, input, why) => { assert.throws(() => h.adoptIdentity(row, input), why); assert.deepEqual(counts(h), was); };
  refused({ id: ID, name: 'Wren' }, { provider: scripted }, /^Error: This traveler is already on staff here as Wren\.$/);
  refused({ id: ID, name: 'Someone Else' }, { provider: scripted }, /^Error: This traveler is already on staff here as Wren\.$/);
  refused({ id: atlas.id, name: 'Borrowed' }, { provider: scripted }, /^Error: This traveler is already on staff here as Atlas\.$/);
  refused({ id: OTHER, name: 'wren' }, { provider: scripted }, /^Error: An agent with that name already exists\.$/);
  refused({ id: OTHER, name: 'ATLAS' }, { provider: scripted }, /^Error: An agent with that name already exists\.$/);
  refused({ id: OTHER, name: 'x'.repeat(41) }, { provider: scripted },
    /^Error: "x{41}" is longer than the 40 characters an agent name can have here\. Rename the traveler in the Godot edition and export again\.$/);
  refused({ id: OTHER, name: 'Sable' }, {}, /provider/i);
  refused({ id: OTHER, name: 'Sable' }, { provider: { kind: 'no-such-kind' } }, /./);
  refused({ id: OTHER, name: 'Sable' }, { provider: scripted, profession: 'p'.repeat(41) }, /profession name/);
  refused({ id: 'crew-' + OTHER.replaceAll('-', ''), name: 'Sable' }, { provider: scripted }, NOT);
  refused({ id: OTHER, name: 'Sable\u202e' }, { provider: scripted }, NOT);
  refused({ id: OTHER }, { provider: scripted }, NOT);
  refused(null, { provider: scripted }, /^Error: Invalid agent\.$/);
  refused({ id: OTHER, name: 'Sable' }, null, /^Error: Invalid agent\.$/);

  const ren = api.harnessHire({ leadId: atlas.id, name: 'Ren', profession: 'Oracle' });
  api.harnessFire(api.harnessReviewFiring(ren.id));
  was = counts(h);
  refused({ id: ren.id, name: 'Ren Again' }, { provider: scripted }, /^Error: Ren was let go from this world under this ID\. Rehire them in HR instead\.$/);

  // An ID the world has written down anywhere, here as a project's name, is not handed to an arrival.
  h.createProject({ name: OTHER });
  was = counts(h);
  assert.equal(h.knowsId(OTHER), true);
  assert.equal(h.knowsId('11111111-2222-3333-4444-555555555555'), false);
  refused({ id: OTHER, name: 'Sable' }, { provider: scripted }, /^Error: This world already holds records under that ID, so the traveler was not added\.$/);
});

test('an ID in the input of an ordinary new agent is never used', t => {
  const { api, h } = world(t);
  const a = h.createAgent({ id: ID, origin: 'godot', name: 'Ada', provider: scripted });
  const b = api.harnessAgentCreate({ id: OTHER, origin: 'godot', name: 'Bo', provider: { kind: 'scripted' } });
  assert.equal([a.id, b.id].some(id => id === ID || id === OTHER), false);
  assert.equal(h.events.list({ limit: 100 }).some(e => e.data.origin !== undefined), false);
  assert.equal(h.knowsId(ID), false);
});

test('agent import takes one traveler from one small regular file', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-adopt-cli-'));
  removeLater(dir);
  const worldDir = path.join(dir, 'world'), script = path.join(dir, 'turns.json');
  fs.writeFileSync(script, JSON.stringify([{ say: 'Hello.' }]));
  const file = (name, content) => { const f = path.join(dir, name); fs.writeFileSync(f, content); return f; };
  const one = file('one.json', JSON.stringify(card(), null, 2));
  const two = file('two.json', JSON.stringify(card([{ id: ID, name: 'Wren' }, { id: OTHER, name: 'Sable Ito' }])));
  const run = (...more) => cli('agent', 'import', '--dir', worldDir, ...more, '--provider', 'scripted', '--script', script);
  const staff = async () => (await cli('agent', 'list', '--dir', worldDir)).text;

  await assert.rejects(cli('agent', 'import', '--dir', worldDir), /^Error: Use: agent import --from F/);
  await assert.rejects(cli('agent', 'import', '--dir', worldDir, '--from', one), /--provider/);
  await assert.rejects(run('--from', path.join(dir, 'missing.json')), /missing\.json was not found\.$/);
  await assert.rejects(run('--from', dir), /is not a regular file, so it was not read\.$/);
  if (process.platform !== 'win32') {
    const link = path.join(dir, 'link.json');
    fs.symlinkSync(one, link);
    await assert.rejects(run('--from', link), /link\.json is not a regular file, so it was not read\.$/);
  }
  await assert.rejects(run('--from', file('big.json', JSON.stringify(card()) + ' '.repeat(64 * 1024))), /big\.json is larger than the 64 KiB a crew file can be\.$/);
  await assert.rejects(run('--from', file('latin1.json', Buffer.from(JSON.stringify(card([{ id: ID, name: 'Zoë' }])), 'latin1'))), NOT);
  await assert.rejects(run('--from', file('bom.json', '\ufeff' + JSON.stringify(card()))), NOT);
  await assert.rejects(run('--from', file('electron.json', JSON.stringify(card(undefined, { edition: 'electron' })))), /written by the Electron edition/);
  await assert.rejects(run('--from', two), /^Error: This file holds 2 travelers \(Wren, Sable Ito\)\. Choose one with --agent N\.$/);
  await assert.rejects(run('--from', two, '--agent', 'nobody'), /No traveler in this file named "nobody"\. Known: Wren, Sable Ito\./);
  assert.equal(await staff(), '', 'no refusal added anyone');

  const done = await run('--from', two, '--agent', 'sable ito', '--profession', 'Oracle');
  assert.equal(done.code, 0);
  assert.equal(done.text, `Took in Sable Ito from the Godot edition as Oracle, using scripted (not AI). Same ID: ${OTHER}. Identity only: no permissions, memory or history came with them.`);
  assert.equal((await run('--from', one)).code, 0);
  assert.deepEqual((await staff()).split('\n').map(l => l.split('  ')[0]), [OTHER, ID]);
  await assert.rejects(run('--from', one), /^Error: This traveler is already on staff here as Wren\.$/);
  assert.deepEqual(JSON.parse(fs.readFileSync(one, 'utf8')), card(), 'the file is left as it was');

  // Round trip: this world's own crew file names the arrival by the same ID.
  const out = path.join(dir, 'back.json');
  await cli('agent', 'export', '--dir', worldDir, '--agent', 'Wren', '--out', out);
  const back = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual([back.edition, back.identities], ['electron', [{ id: ID, name: 'Wren', profession: 'Engineer' }]]);
});
