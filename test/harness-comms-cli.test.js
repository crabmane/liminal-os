'use strict';
// Phase 5b-1 from the terminal: letting another program read a part of a world, the list of
// accesses, ending one, and the record of calls. `mcp serve` is not here yet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main, line } = require('../src/harness/cli');
const { Harness } = require('../src/harness');
const { CAPABILITIES } = require('../src/harness/comms');
const { removeLater } = require('./tempdir');

function world() {
  const dir = path.join(removeLater(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'harness-comms-cli-')))), 'world');
  const w = { dir, inside(fn, now = Date.now) { const h = new Harness(dir, { now }); try { return fn(h); } finally { h.close(); } },
    async cli(...args) { const lines = []; const code = await main([...args, '--dir', dir], (l) => lines.push(String(l))); return { code, text: lines.join('\n') }; } };
  w.project = w.inside((h) => { h.createProject({ name: 'Zephyr Reach' }); return h.createProject({ name: 'Atlas' }).id; });
  return w;
}

test('mcp grant says what is opened, shows the secret once, and prints settings that start this command line', async () => {
  const w = world(), r = await w.cli('mcp', 'grant', '--name', 'Desk helper', '--can', 'tasks.read, projects.read', '--project', 'atlas', '--days', '3');
  assert.equal(r.code, 0);
  const g = w.inside((h) => h.comms.grants()[0]);
  assert.deepEqual([g.name, g.capabilities, g.projectId, g.expiresAt - g.createdAt], ['Desk helper', ['projects.read', 'tasks.read'], w.project, 3 * 86400000]);
  assert.match(r.text, new RegExp(`^Access “Desk helper” is open for project Atlas, until \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC\\. ID: ${g.id}\\n  Projects: The names of the projects this access covers\\.\\n  Tasks: Tasks, with their goals and final reports\\.\\n`));
  assert.match(r.text, /What it reads goes to the other program, and from there wherever that program sends it\./);
  assert.match(r.text, /The secret is shown only now\. Whoever has it can read what is listed above:/);
  const secret = /^ {2}(lmcp_[A-Za-z0-9_-]{43})$/m.exec(r.text)[1];
  assert.equal(w.inside((h) => h.comms.authenticate(secret)), g.id);
  const set = JSON.parse(r.text.slice(r.text.indexOf('{\n'))).mcpServers['liminal-os'];
  assert.deepEqual(set, { command: process.execPath, args: [require.resolve('../src/harness/cli'), 'mcp', 'serve', '--dir', w.dir], env: { LIMINAL_MCP_SECRET: secret } });
  assert.equal(set.args.join(' ').includes(secret), false, 'the secret goes in the environment, never on a command line that others can list');
  // Never again, in any command.
  for (const args of [['mcp', 'grants'], ['mcp'], ['mcp', 'calls'], ['status'], ['events'], ['mcp', 'revoke', 'Desk helper'], ['mcp', 'grants']]) assert.equal((await w.cli(...args)).text.includes(secret.slice(5)), false, args.join(' '));
});

test('all projects is a choice of its own, and a wrong grant makes nothing', async () => {
  const w = world(), no = (args, re) => assert.rejects(w.cli('mcp', 'grant', ...args), re);
  await no(['--name', 'A', '--can', 'tasks.read'], /^Error: Use: mcp grant --name N --can LIST \(--project N \| --all-projects\)/);
  await no(['--name', 'A', '--can', 'tasks.read', '--project', 'atlas', '--all-projects'], /Use: mcp grant/);
  await no(['--can', 'tasks.read', '--all-projects'], /Use: mcp grant/);
  await no(['--name', 'A', '--all-projects'], /Use: mcp grant/);
  await no(['--name', 'A', '--can', 'everything', '--all-projects'], /Choose what the access may do, from: org\.read/);
  await no(['--name', 'A', '--can', 'tasks.read', '--project', 'nope'], /No project named "nope"/);
  await no(['--name', 'A', '--can', 'tasks.read', '--all-projects', '--days', 'x'], /--days takes a whole number/);
  await no(['--name', 'A', '--can', 'tasks.read', '--all-projects', '--days', '0'], /from 1 to 3650/);
  assert.match((await w.cli('mcp', 'grants')).text, /^No other program has access\. "mcp grant" makes one\.$/);
  assert.match((await w.cli('mcp', 'calls')).text, /^No other program has called yet\.$/);
  const r = await w.cli('mcp', 'grant', '--name', 'Wide', '--can', 'org.read', '--all-projects');
  assert.match(r.text, /^Access “Wide” is open for all projects, until you revoke it\./);
  assert.match(r.text, /The organization: .*This is about the whole organization, also when the access is for one project\./);
  const help = (await w.cli('help')).text;
  for (const c of CAPABILITIES) assert.ok(help.includes(c.id), `help names ${c.id}`);
  await assert.rejects(w.cli('mcp', 'nonsense'), /Use: mcp grant \| grants \| revoke <id or name> \| calls/);
});

test('mcp grants, revoke and calls show who has access, end one for good, and what was used', async () => {
  const w = world(), ids = w.inside((h) => ['One', 'Twin', 'Twin'].map((name) => h.comms.create({ name, capabilities: ['tasks.read'], projectId: w.project }).grant.id));
  w.inside((h) => { h.comms.create({ name: 'Short', capabilities: ['org.read'], allProjects: true, days: 1 }); }, () => Date.now() - 2 * 86400000);
  w.inside((h) => { h.comms.call(ids[0], 'list_tasks', {}); assert.throws(() => h.comms.call(ids[0], 'usage_report', {})); });
  let text = (await w.cli('mcp', 'grants')).text;
  assert.match(text, new RegExp(`^${ids[0].slice(0, 8)}  open     One · project Atlas · tasks\\.read\\n +made .* · no end date · last used `, 'm'));
  assert.match(text, /  ended    Short · all projects · org\.read\n +made .* · ends .* · never used/);
  text = (await w.cli('mcp', 'calls')).text;
  assert.match(text, /^\d{4}-\d\d-\d\d \d\d:\d\d UTC  refused  usage_report +One\n\d{4}-\d\d-\d\d \d\d:\d\d UTC  ok       list_tasks +One · 24 bytes$/);
  await assert.rejects(w.cli('mcp', 'revoke'), /Use: mcp revoke <id or name>/);
  await assert.rejects(w.cli('mcp', 'revoke', 'Nobody'), /No such access\./);
  await assert.rejects(w.cli('mcp', 'revoke', 'Twin'), /More than one access fits that\. Give the whole id\./);
  assert.equal(w.inside((h) => h.comms.grants().filter((g) => g.status === 'revoked').length), 0, 'an unclear name ends nothing');
  assert.equal((await w.cli('mcp', 'revoke', ids[1])).text, 'Access “Twin” is revoked. Its next call is refused.');
  assert.equal((await w.cli('mcp', 'revoke', 'Twin')).text, 'Access “Twin” is revoked. Its next call is refused.', 'the one that was still open');
  assert.equal((await w.cli('mcp', 'revoke', ids[0].slice(0, 13))).text, 'Access “One” is revoked. Its next call is refused.');
  assert.equal((await w.cli('mcp', 'revoke', ids[0])).text, 'Access “One” was already revoked.');
  assert.match((await w.cli('mcp', 'grants')).text, / {2}revoked  One · .*\n.* · revoked \d{4}/);
  w.inside((h) => { for (const id of ids) assert.throws(() => h.comms.call(id, 'list_tasks', {}), { code: 'refused' }); });
});

test('the event log tells of accesses, calls and proposals in words, and a name is printed so that a terminal obeys nothing in it', async () => {
  const w = world(), id = w.inside((h) => { const x = h.comms.create({ name: 'Turn\u202eed', capabilities: ['tasks.read'], allProjects: true }).grant.id; h.comms.call(x, 'list_tasks', {}); h.comms.revoke(x); return x; });
  w.inside((h) => {
    h.events.append('mcp.request', { requestId: 'aaaaaaaa-1', grantId: id, tool: 'propose_task', state: 'pending' });
    const said = h.events.list().filter((e) => e.type.startsWith('mcp.')).map((e) => line(h, e)).join('\n');
    for (const x of [`access ${id.slice(0, 8)} for another program created`, `access ${id.slice(0, 8)} called list_tasks: ok`, `access ${id.slice(0, 8)} for another program revoked`, `proposal aaaaaaaa from access ${id.slice(0, 8)} pending`]) assert.ok(said.includes(x), x + '\n' + said);
  });
  const text = (await w.cli('mcp', 'grants')).text;
  assert.ok(text.includes('Turn\\u{202e}ed') && !text.includes('\u202e'));
});
