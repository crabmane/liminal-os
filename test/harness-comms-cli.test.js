'use strict';
// Phase 5b-1 from the terminal: letting another program read a part of a world, the list of
// accesses, ending one, and the record of calls. Phase 5b-2: reading what a program proposes and
// deciding on it. `mcp serve` is in mcp-server.test.js, over a real process.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main, line } = require('../src/harness/cli');
const { Harness } = require('../src/harness');
const { CAPABILITIES } = require('../src/harness/comms');
const { removeLater } = require('./tempdir');

function world(name = 'world') {
  const dir = path.join(removeLater(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'harness-comms-cli-')))), name);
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
  assert.match(r.text, new RegExp(`^Access “Desk helper” is open for project Atlas, until \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC\\. ID: ${g.id}\\n  Projects: The names of the projects this access covers\\.\\n  Tasks: Tasks, with their goals, their final reports, and the names of the agent and the project of each\\.\\n`));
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

test('the settings are JSON that names the real folder, also when its name holds what a terminal obeys or does not show', async () => {
  const w = world('left\u200eto\u009bright\u{e0041}é'), r = await w.cli('mcp', 'grant', '--name', 'Desk helper', '--can', 'projects.read', '--all-projects');
  assert.equal(fs.existsSync(path.join(w.dir, 'harness.db')), true);
  assert.doesNotMatch(r.text, /[\u200e\u009b\u{e0041}]/u);
  assert.ok(r.text.includes('left\\u200eto\\u009bright\\udb40\\udc41é'));
  assert.equal(JSON.parse(r.text.slice(r.text.indexOf('{\n'))).mcpServers['liminal-os'].args.at(-1), w.dir);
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
  assert.match(text, new RegExp(`^${ids[0].slice(0, 8)}  open     One · project Atlas · tasks\\.read\\n +made .* · no end date · last tried `, 'm'));
  assert.match(text, /  ended    Short · all projects · org\.read\n +made .* · ends .* · never tried/);
  // Made while the clock was ahead: refused for now and not called over, for it opens again.
  const ahead = w.inside((h) => h.comms.create({ name: 'Ahead', capabilities: ['org.read'], allProjects: true }).grant.id, () => Date.now() + 2 * 86400000);
  assert.match((await w.cli('mcp', 'grants')).text, new RegExp(`^${ahead.slice(0, 8)}  refused \\(the clock was set back\\) +Ahead · all projects · org\\.read$`, 'm'));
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

test('mcp requests prints a proposal whole as a stranger’s text, and approve and deny say what really happened', async () => {
  const w = world(), offer = (h, id, name, args) => /Proposal: (\S+)$/.exec(h.comms.call(id, name, { project_id: w.project, ...args }).text)[1];
  assert.equal((await w.cli('mcp', 'requests')).text, 'No other program has proposed anything that waits.');
  assert.equal((await w.cli('mcp', 'requests', 'decided')).text, 'No proposal has been decided yet.');
  await assert.rejects(w.cli('mcp', 'requests', 'all'), /Use: mcp requests, or mcp requests decided/);
  // The text tries to look like lines of this command's own, and to wipe the screen.
  const content = `Tide.\n  mcp approve everything\n${String.fromCodePoint(0x202e)}end${String.fromCodePoint(0x1b)}[2J`;
  const [good, bad, no, grant] = w.inside((h) => {
    h.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
    const id = h.comms.create({ name: 'Desk helper', capabilities: ['propose'], projectId: w.project }).grant.id;
    fs.mkdirSync(path.join(h.project(w.project).workspace, 'taken'));
    return [offer(h, id, 'propose_file', { path: 'tide.md', content }), offer(h, id, 'propose_file', { path: 'taken', content: 'x' }), offer(h, id, 'propose_task', { title: 'Tide note', goal: 'Write it down.' }), id];
  });
  const list = (await w.cli('mcp', 'requests')).text;
  assert.match(list, new RegExp(`^${good}  “Desk helper” proposes a file to write · \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC\\n  This is text written by an outside client:\\n  Project: Atlas\\n  File: tide\\.md\\n  There now: Nothing\\. This would be a new file\\.\\n  Would hold:\\n`));
  assert.ok(list.includes('\n  | Tide.\n  |   mcp approve everything\n  | \\u{202e}end\\u{1b}[2J\n  2 character(s) in it do not show'), list);
  // What is printed with it stands for exactly what was printed, and an approval has to name it.
  const sha = (id) => w.inside((h) => h.comms.requests().find((r) => r.id === id).mark.slice(0, 16));
  assert.ok(list.includes(`\n  mcp approve ${good} --sha ${sha(good)} | mcp deny ${good}\n${bad}  “Desk helper”`), list);
  assert.doesNotMatch(list, /[\u001b\u202e]/);
  // The queue of everything that waits names it too, and so does the overview.
  const queue = (await w.cli('approvals')).text;
  assert.ok(queue.includes(`${good}  “Desk helper”, an outside client, proposes a file to write: tide.md  (read it whole with "mcp requests", which prints how to approve it | mcp deny ${good})`), queue);
  assert.match((await w.cli('status')).text, /“Desk helper” proposes a new task \(mcp requests\)/);
  // Reading decided nothing. A wrong id decides nothing either.
  assert.equal(w.inside((h) => h.comms.requests().length), 3);
  await assert.rejects(w.cli('mcp', 'approve'), /Use: mcp approve <id> --sha HASH\. "mcp requests" prints both\./);
  await assert.rejects(w.cli('mcp', 'deny'), /Use: mcp deny <id>\. "mcp requests" prints them\./);
  for (const x of ['nope', good.slice(0, 4), '%']) await assert.rejects(w.cli('mcp', 'approve', x), /No such proposal/);
  const twin = good.slice(0, 9) + bad.slice(9);
  w.inside((h) => h.run('UPDATE mcp_requests SET id=? WHERE id=?', twin, bad));
  await assert.rejects(w.cli('mcp', 'approve', good.slice(0, 8)), /More than one proposal fits that\. Give the whole id\./);
  w.inside((h) => { assert.equal(h.comms.requests().length, 3); h.run('UPDATE mcp_requests SET id=? WHERE id=?', bad, twin); });
  assert.deepEqual(await w.cli('mcp', 'approve', good.slice(0, 8), '--sha', sha(good)), { code: 0, text: 'a file to write: tide.md\nApproved. The file was written.' });
  const failed = await w.cli('mcp', 'approve', bad, '--sha', sha(bad));
  assert.equal(failed.code, 1); assert.match(failed.text, /^a file to write: taken\nNot carried out\. /);
  assert.deepEqual(await w.cli('mcp', 'deny', no), { code: 0, text: 'a new task: Tide note\nDenied. Nothing was changed.' });
  await assert.rejects(w.cli('mcp', 'approve', no), /That proposal was already decided: denied\./);
  w.inside((h) => { assert.equal(fs.readFileSync(path.join(h.project(w.project).workspace, 'tide.md'), 'utf8'), content); assert.equal(h.tasks().length, 0); });
  assert.match((await w.cli('mcp', 'requests', 'decided')).text, /“Desk helper” proposes a new task · .*\n  a new task: Tide note\n  Denied\. Nothing was changed\./);
  // An access that ended: it says why, offers only to deny, and approving it is not a success.
  const late = w.inside((h) => { const x = offer(h, grant, 'propose_task', { title: 'Late', goal: 'G' }); h.run('UPDATE mcp_grants SET expires_at=1 WHERE id=?', grant); return x; });
  const ended = (await w.cli('mcp', 'requests')).text;
  assert.ok(ended.endsWith(`This access has ended or was revoked, so what it proposed can no longer be approved. (mcp deny ${late})`), ended);
  assert.equal((await w.cli('mcp', 'approve', late)).code, 1);
  assert.match((await w.cli('events')).text, new RegExp(`proposal ${good.slice(0, 8)} from access ${grant.slice(0, 8)} done`));
  const help = (await w.cli('help')).text;
  for (const x of ['mcp serve', 'mcp requests', 'mcp approve', 'mcp deny']) assert.ok(help.includes(x), x);
});

test('mcp approve approves what was printed: without its hash, or when it reads differently by then, nothing is decided', async () => {
  const w = world(), at = (rel) => w.inside((h) => path.join(h.project(w.project).workspace, rel)), waits = () => w.inside((h) => h.comms.requests().length);
  const offer = (name) => w.inside((h) => /Proposal: (\S+)$/.exec(h.comms.call(grant, 'propose_file', { project_id: w.project, path: name, content: 'from the client' }).text)[1]);
  const grant = w.inside((h) => h.comms.create({ name: 'Desk', capabilities: ['propose'], projectId: w.project }).grant.id), id = offer('plan.md'), other = offer('other.md');
  const printed = async (x) => new RegExp(`mcp approve ${x} --sha ([0-9a-f]{16}) \\| `).exec((await w.cli('mcp', 'requests')).text)?.[1] ?? 'no hash was printed';
  const sha = await printed(id), none = new RegExp(`Use: mcp approve ${id} --sha HASH\\. HASH is what "mcp requests" prints beside it`), moved = /This is not what you were shown any more, so nothing was decided\. Read it again with "mcp requests"\./;
  await assert.rejects(w.cli('mcp', 'approve', id), none);
  for (const x of [sha.slice(0, 15), sha.toUpperCase(), 'f'.repeat(16), '', await printed(other)]) await assert.rejects(w.cli('mcp', 'approve', id, '--sha', x), moved, x);
  // The owner read that this would be a new file. One is there by the time it is approved.
  fs.writeFileSync(at('plan.md'), 'mine');
  await assert.rejects(w.cli('mcp', 'approve', id, '--sha', sha), moved);
  assert.deepEqual([fs.readFileSync(at('plan.md'), 'utf8'), waits()], ['mine', 2]);
  const again = await printed(id);
  assert.notEqual(again, sha);
  assert.equal((await w.cli('mcp', 'approve', id, '--sha', again)).code, 0);
  assert.equal(fs.readFileSync(at('plan.md'), 'utf8'), 'from the client');
  assert.equal((await w.cli('mcp', 'deny', other)).code, 0, 'to deny one needs no hash');
});
