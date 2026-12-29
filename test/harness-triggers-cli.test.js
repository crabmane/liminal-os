'use strict';
// Phase 4d from the terminal: choosing what starts a workflow, its last look and problem, the
// secret of a webhook, the weekly and monthly schedules, and `harness serve` taking a real call.
// Agents are scripted test fixtures (labelled so). Where time has to pass, the harness clock is
// moved in this process, so no test waits for a look.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { main, line } = require('../src/harness/cli');
const { Harness } = require('../src/harness');
const { PROBLEM } = require('../src/harness/watch');
const { removeLater } = require('./tempdir');

const KEEP = [{ id: 'keep', kind: 'archive' }];
const LIMITS = [/only from this computer, unless you open it/, /only while something listens for it: “harness serve”, or the app’s window after you press “Listen for calls”/, /not running is lost: the sender has to call again/];

// A world folder with one project and the given workflows, each a single archive step: such a run is
// over the moment it starts. `inside` opens it here for a moment, at a clock of this test's own.
function world(t, flows) {
  const dir = path.join(removeLater(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'harness-triggers-cli-')))), 'world');
  const clock = { now: Date.now() };
  const w = { dir, clock,
    inside(fn) { const h = new Harness(dir, { now: () => clock.now }); try { return fn(h); } finally { h.close(); } },
    async cli(...args) { const lines = []; const code = await main([...args, '--dir', dir], (l) => lines.push(String(l))); return { code, text: lines.join('\n'), lines }; },
    of: (name) => w.inside((h) => h.automation.list().find((x) => x.name === name)),
    turn(ms = 15000) { w.inside((h) => { clock.now += ms; for (let i = 0; i < 4; i++) h.automation.tick(); }); } };
  w.ids = w.inside((h) => {
    const projectId = h.createProject({ name: 'Garden' }).id;
    w.ws = h.project(projectId).workspace;
    return Object.fromEntries(Object.entries(flows).map(([name, extra]) => [name, h.automation.create({ name, projectId, steps: KEEP, ...extra }).id]));
  });
  return w;
}

test('workflow trigger sets each kind, and says plainly what will start it', async (t) => {
  const w = world(t, { Digest: {} });
  const set = async (...args) => { const r = await w.cli('workflow', 'trigger', 'digest', ...args); assert.equal(r.code, 0); return { said: r.text, trigger: w.of('Digest').trigger }; };
  let r = await set('--on', 'task');
  assert.deepEqual(r.trigger, { on: 'task.done' });
  assert.equal(r.said, '“Digest” runs when a task finishes.');
  r = await set('--on', 'file');
  assert.deepEqual(r.trigger, { on: 'file.changed', path: '.' });
  assert.match(r.said, /^“Digest” runs when a file changes in the project folder\.\nThe first look takes the starting point and starts nothing\.\n {2}It looks about every 10 seconds/);
  r = await set('--on', 'file', '--path', 'docs/plan.md');
  assert.deepEqual(r.trigger, { on: 'file.changed', path: 'docs/plan.md' });
  assert.match(r.said, /runs when a file changes at docs\/plan\.md\./);
  r = await set('--on', 'commit');
  assert.deepEqual(r.trigger, { on: 'repo.commit' });
  assert.match(r.said, /runs when the project repository has a new commit\.\nThe first look takes the starting point/);
  r = await set('--on', 'webhook');
  assert.deepEqual(r.trigger, { on: 'webhook' });
  assert.match(r.said, /runs when a call comes in\.\nEvery call is refused until it has a secret: workflow hook "Digest"\n/);
  for (const limit of LIMITS) assert.match(r.said, limit);
  await w.cli('workflow', 'off', 'digest');
  assert.match((await set('--on', 'commit')).said, /new commit once you turn it on\./);
  r = await set('--none');
  assert.equal(r.trigger, null);
  assert.equal(r.said, '“Digest” runs by hand once you turn it on.');
});

test('a trigger that is not one is refused, and what was set stays', async (t) => {
  const w = world(t, { Digest: { trigger: { on: 'repo.commit' } } });
  const bad = (said, ...args) => assert.rejects(w.cli('workflow', 'trigger', ...args), said, args.join(' '));
  const use = /^Error: Use: workflow trigger <name> --on task\|file\|commit\|webhook \| --none/;
  await bad(use, 'digest');
  await bad(use, 'digest', '--on', 'calendar');
  await bad(use, 'digest', '--on', 'toString');
  await bad(use, 'digest', '--on', 'file.changed');
  await bad(use, 'digest', '--on', 'task', '--none');
  await bad(use, 'digest', '--path', 'docs');
  await bad(use, 'digest', '--none', '--path', 'docs');
  await bad(use, 'digest', '--on', 'commit', '--path', 'docs');
  await bad(/No workflow named "nobody"/, 'nobody', '--on', 'task');
  for (const p of ['../other', '/etc', '.git', 'a\nb']) await bad(/project workspace|not allowed|\.git|short relative path/, 'digest', '--on', 'file', '--path', p);
  assert.deepEqual(w.of('Digest').trigger, { on: 'repo.commit' });
  await assert.rejects(w.cli('workflow', 'nothing'), /schedule\|trigger\|hook/);
});

test('list and status show what starts a workflow, its last look and its problem', async (t) => {
  const w = world(t, { ByHand: {}, Commits: { trigger: { on: 'repo.commit' } }, Files: { trigger: { on: 'file.changed', path: 'docs' } }, Tasks: { trigger: { on: 'task.done' }, schedule: { daily: '07:00' } } });
  const at = () => new Date(w.clock.now).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const listed = async (name) => { const { lines } = await w.cli('workflow', 'list'), i = lines.findIndex((l) => l.startsWith(name)); return lines.slice(i, i + (lines[i + 1]?.startsWith('  ') ? 2 : 1)); };
  assert.match((await listed('ByHand')).join('\n'), /^ByHand +on +1 steps · by hand · Garden · last run never$/);
  assert.match((await listed('Tasks')).join('\n'), /^Tasks +on +1 steps · daily 07:00, when a task finishes · Garden · last run never$/);
  assert.equal((await listed('Files'))[1], '  last look never · There is no starting point yet. The first look takes it and starts nothing.');
  w.turn();
  let [head, look] = await listed('Files');
  assert.match(head, /· when a file changes at docs ·/);
  assert.equal(look, `  last look ${at()} · problem: ${PROBLEM.missing}`);
  assert.equal((await listed('Commits'))[1], `  last look ${at()} · problem: ${PROBLEM.repo}`);
  // One that never ran is asked about by its name.
  const byName = await w.cli('workflow', 'status', 'files');
  assert.deepEqual(byName.lines, ['Files · on · last run never', '  starts when a file changes at docs', look]);
  fs.mkdirSync(path.join(w.ws, 'docs')); fs.writeFileSync(path.join(w.ws, 'docs', 'a.md'), 'x');
  w.turn();
  assert.equal((await listed('Files'))[1], `  last look ${at()} · Noticed: 1 file changed. It starts when two looks in a row agree.`);
  w.turn();
  const run = w.inside((h) => h.automation.runs({ workflowId: w.ids.Files }));
  assert.equal(run.length, 1);
  const byRun = await w.cli('workflow', 'status', run[0].id.slice(0, 8));
  assert.match(byRun.lines[0], /^Files · done \(event, started /);
  assert.equal(byRun.lines[1], '  starts when a file changes at docs');
  assert.match(byRun.lines[2], /^ {2}last look \d{4}-\d\d-\d\d \d\d:\d\d UTC · /);
  assert.match(byRun.lines[3], /^ {2}keep +archive +done/);
  assert.equal(byRun.text.match(/a\.md/), null, 'the name of the file is not repeated here');
  await w.cli('workflow', 'off', 'files');
  assert.equal((await w.cli('workflow', 'status', 'files')).lines[1], '  starts when a file changes at docs, once you turn it on');
  await assert.rejects(w.cli('workflow', 'status', 'nobody'), /No workflow run with id nobody/);
  await assert.rejects(w.cli('workflow', 'status'), /No workflow run with id \(none\)/);
});

test('a path that would turn or wipe the line is printed as codes', async (t) => {
  const w = world(t, { Files: {} }), hostile = 'docs/\u202etxt.exe\u009b2J';
  const said = [(await w.cli('workflow', 'trigger', 'files', '--on', 'file', '--path', hostile)).text];
  assert.equal(w.of('Files').trigger.path, hostile);
  said.push((await w.cli('workflow', 'list')).text, (await w.cli('workflow', 'status', 'files')).text, (await w.cli('workflow', 'schedule', 'files', '--daily', '07:00')).text);
  w.turn();
  const id = w.inside((h) => h.automation.start(w.ids.Files).id);
  said.push((await w.cli('workflow', 'status', id)).text);
  for (const text of said) {
    assert.ok(text.includes('docs/\\u{202e}txt.exe\\u{9b}2J'), text);
    assert.doesNotMatch(text, /[\u202e\u009b]/);
  }
});

test('workflow hook prints a new secret once, and it is nowhere else', async (t) => {
  const w = world(t, { Hook: { trigger: { on: 'webhook' } }, Other: { trigger: { on: 'task.done' } } });
  assert.match((await w.cli('workflow', 'list')).text, /when a call comes in[^\n]*\n {2}It has no secret yet, so every call is refused\.$/m);
  const made = await w.cli('workflow', 'hook', 'hook');
  const secrets = made.text.match(/\b[0-9a-f]{64}\b/g);
  assert.equal(secrets.length, 1, 'printed once');
  const [secret] = secrets;
  assert.match(made.text, /shown this once/);
  assert.ok(made.text.includes(`/v1/hooks/${w.ids.Hook}`) && made.text.includes('Authorization: Bearer <the secret>'));
  for (const limit of LIMITS) assert.match(made.text, limit);
  assert.doesNotMatch(made.text, /The workflow is off/);
  const opens = (s) => w.inside((h) => { try { h.automation.hookCheck(w.ids.Hook, s); return true; } catch { return false; } });
  assert.equal(opens(secret), true);
  const file = path.join(path.dirname(w.dir), 'hook.json');
  const later = [];
  for (const args of [['list'], ['status', 'hook'], ['show', 'hook'], ['runs'], ['export', 'hook', '--out', file]]) later.push((await w.cli('workflow', ...args)).text);
  later.push((await w.cli('events')).text, (await w.cli('status')).text, fs.readFileSync(file, 'utf8'));
  assert.match(later[0], / {2}It has a secret\. A call starts it while something listens for calls\./);
  assert.ok(!later.join('\n').includes(secret));
  assert.ok(!later.join('\n').includes(w.inside((h) => h.get('SELECT secret_sha FROM workflow_watch').secret_sha)));
  await w.cli('workflow', 'off', 'hook');
  const second = await w.cli('workflow', 'hook', 'hook');
  assert.match(second.text, /The workflow is off, so every call is refused until you turn it on: workflow on "Hook"/);
  await w.cli('workflow', 'on', 'hook');
  assert.equal(opens(secret), false, 'the one before it no longer works');
  assert.equal(opens(/\b[0-9a-f]{64}\b/.exec(second.text)[0]), true);
  await assert.rejects(w.cli('workflow', 'hook', 'other'), /“Other” is not started by a call\. Choose that trigger first\./);
  await assert.rejects(w.cli('workflow', 'hook'), /No workflow named/);
});

test('--weekly and --monthly write a cron schedule', async (t) => {
  const w = world(t, { Digest: {} });
  const set = async (...args) => { const { text } = await w.cli('workflow', 'schedule', 'digest', ...args); return [w.of('Digest').schedule, text]; };
  for (const [option, value, cron] of [['--weekly', 'mon@09:00', '0 9 * * 1'], ['--weekly', 'SUN@23:59', '59 23 * * 0'], ['--weekly', 'sat@00:05', '5 0 * * 6'], ['--monthly', '1@09:00', '0 9 1 * *'], ['--monthly', '31@18:30', '30 18 31 * *']]) {
    const [schedule, text] = await set(option, value);
    assert.deepEqual(schedule, { cron }, value);
    assert.ok(text.startsWith(`“Digest” runs cron ${cron}; next `), text);
  }
  const next = new Date(w.of('Digest').nextRunAt);
  assert.deepEqual([next.getDate(), next.getHours(), next.getMinutes()], [31, 18, 30], 'on the clock of this computer');
  for (const value of ['monday@09:00', 'mon', 'mon@9:00', 'mon@24:00', 'mon@09:60', '1@09:00', 'mon@09:00 ', '']) await assert.rejects(set('--weekly', value), /--weekly takes a day and a time/, value);
  for (const value of ['0@09:00', '32@09:00', '1@9:00', 'mon@09:00', '1,2@09:00', '*@09:00', '']) await assert.rejects(set('--monthly', value), /--monthly takes a day of the month/, value);
  for (const args of [[], ['--weekly', 'mon@09:00', '--monthly', '1@09:00'], ['--every', '30', '--weekly', 'mon@09:00'], ['--none', '--daily', '07:00']]) await assert.rejects(set(...args), /Use: workflow schedule .*--weekly mon@09:00 \| --monthly 1@09:00.*one of them/);
  assert.deepEqual(w.of('Digest').schedule, { cron: '30 18 31 * *' }, 'a refused one changes nothing');
  assert.equal((await set('--none'))[0], null);
});

test('the event lines say what was noticed, never which file or what was sent', async (t) => {
  const w = world(t, { Files: { trigger: { on: 'file.changed' } }, Commits: { trigger: { on: 'repo.commit' } }, Hook: { trigger: { on: 'webhook' } } });
  w.turn();
  const { secret } = w.inside((h) => h.automation.hookSecret(w.ids.Hook));
  w.inside((h) => { h.automation.hook(w.ids.Hook, secret, 'private words'); h.automation.hook(w.ids.Hook, secret, 'more private words'); });
  w.turn(0); w.turn();
  fs.writeFileSync(path.join(w.ws, 'private.md'), 'x'); fs.writeFileSync(path.join(w.ws, 'other.md'), 'x');
  w.turn(); w.turn();
  const { text } = await w.cli('events');
  for (const said of ['workflow "Files" now waits for a changed file', 'workflow "Files" noticed 2 changed files', 'workflow "Files" started because of 2 changed files',
    'workflow "Hook" now waits for a call', 'workflow "Hook" noticed a call', 'workflow "Hook" started because of 2 calls', `workflow "Commits" cannot look for a new commit: ${PROBLEM.repo}`]) assert.ok(text.includes(said), `${said}\n${text}`);
  assert.doesNotMatch(text, /private|other\.md|undefined|workflow\.trigger/);
  const one = (data) => w.inside((h) => line(h, { type: 'workflow.trigger', at: 0, data: { workflow: 'X', ...data } })).replace(/^.*? (?=workflow)/, '');
  assert.equal(one({ kind: 'commit', state: 'noticed', count: 1 }), 'workflow "X" noticed a new commit');
  assert.equal(one({ kind: 'commit', state: 'started', count: 3 }), 'workflow "X" started because of 3 new commits');
  // A count of 0 is a branch that no longer holds the last commit seen, with nothing new on it.
  assert.equal(one({ kind: 'commit', state: 'noticed', count: 0 }), 'workflow "X" noticed another branch or a rewritten history');
  assert.equal(one({ kind: 'commit', state: 'started', count: 0 }), 'workflow "X" started because of another branch or a rewritten history');
});

test('the help names the new commands', async () => {
  const lines = [];
  assert.equal(await main(['help'], (l) => lines.push(l)), 0);
  for (const said of ['workflow trigger <name> --on task|file|commit|webhook [--path P] | --none', 'workflow hook <name>', '--weekly mon@09:00', '--monthly 1@09:00']) assert.ok(lines.join('\n').includes(said), said);
});

// `harness serve` as its own process, stopped by its pid when the test ends.
async function serving(t, dir) {
  const child = spawn(process.execPath, [path.resolve(__dirname, '../src/harness/cli.js'), 'serve', '--dir', dir, '--port', '0', '--observer-port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const s = { log: '', port: null, async until(said) { for (let i = 0; i < 300 && !said.test(s.log) && child.exitCode === null; i++) await delay(100); assert.match(s.log, said); } };
  for (const from of [child.stdout, child.stderr]) from.setEncoding('utf8').on('data', (c) => { s.log += c; });
  const exited = once(child, 'exit');
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; } });
  await s.until(/for calls/);
  s.port = Number(/Harness API on http:\/\/127\.0\.0\.1:(\d+)\//.exec(s.log)[1]);
  s.observer = Number(/observer on http:\/\/127\.0\.0\.1:(\d+)\//.exec(s.log)[1]);
  return s;
}

test('harness serve says how many hooks are listening, and a call to one starts its workflow', async (t) => {
  const w = world(t, { Hook: { trigger: { on: 'webhook' } }, Second: { trigger: { on: 'webhook' } }, Off: { trigger: { on: 'webhook' }, enabled: false }, Files: { trigger: { on: 'file.changed' } } });
  const secret = /\b[0-9a-f]{64}\b/.exec((await w.cli('workflow', 'hook', 'hook')).text)[0];
  await w.cli('workflow', 'hook', 'off');
  const quiet = world(t, { ByHand: {} });
  const [s, none] = await Promise.all([serving(t, w.dir), serving(t, quiet.dir)]);
  assert.ok(s.log.includes(`1 workflow listens for calls on http://127.0.0.1:${s.port}/v1/hooks/<workflow id>, each with its own secret`), s.log);
  assert.match(none.log, /No workflow listens for calls/);
  const call = (key, name = 'Hook', port = s.port) => fetch(`http://127.0.0.1:${port}/v1/hooks/${w.ids[name]}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{"private":"words"}', signal: AbortSignal.timeout(20000) });
  const token = fs.readFileSync(path.join(w.dir, 'harness-token'), 'utf8').trim();
  assert.equal((await call(token)).status, 401);
  // A secret made in another terminal works at once.
  const second = /\b[0-9a-f]{64}\b/.exec((await w.cli('workflow', 'hook', 'second')).text)[0];
  const watched = await call(secret, 'Hook', s.observer);
  assert.deepEqual([watched.status, (await watched.json()).error], [401, 'Missing or wrong token.'], 'the read-only listener takes no calls');
  const r = await call(secret);
  assert.deepEqual([r.status, (await r.json()).noted], [202, true]);
  assert.equal((await call(second, 'Second')).status, 202);
  await s.until(/workflow "Hook" run [0-9a-f]{8} is done \(event\)/);
  await s.until(/workflow "Second" run [0-9a-f]{8} is done \(event\)/);
  assert.match(s.log, /workflow "Hook" started because of a call/);
  for (const hidden of [secret, second, token, 'private']) assert.ok(!s.log.includes(hidden));
});

// The program looks by the real clock, about every 10 seconds, and starts once two looks saw the same
// change. The first look was taken here a minute ago, so the program looks as soon as it runs.
test('run --watch stays until it is stopped, and a changed file starts its workflow once', async (t) => {
  const w = world(t, { Files: { trigger: { on: 'file.changed' } } });
  w.clock.now = Date.now() - 60000;
  w.turn(0);
  assert.ok(w.inside((h) => h.automation.watch(w.ids.Files)).lastLook, 'it has its starting point');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const watching = async () => {
    const child = spawn(process.execPath, [path.resolve(__dirname, '../src/harness/cli.js'), 'run', '--watch', '--dir', w.dir], { stdio: ['ignore', 'pipe', 'pipe'], env });
    const exited = once(child, 'exit'), r = { log: '', over: () => child.exitCode !== null || child.signalCode !== null,
      until: async (said) => { for (let i = 0; i < 450 && !r.over() && !said.test(r.log); i++) await delay(100); assert.match(r.log, said); },
      stop: async (signal) => { child.kill(signal); const [code] = await exited; if (process.platform !== 'win32') assert.equal(code, 0, 'stopping it is no failure: ' + signal); } };
    for (const from of [child.stdout, child.stderr]) from.setEncoding('utf8').on('data', (c) => { r.log += c; });
    t.after(async () => { if (!r.over()) { child.kill('SIGKILL'); await exited; } });
    await r.until(/Watching\./);
    return r;
  };
  const first = await watching();
  await delay(1500);
  assert.equal(first.over(), false, 'it is still there: ' + first.log);
  fs.writeFileSync(path.join(w.ws, 'letter.txt'), 'one letter\n');
  await first.until(/workflow "Files" run [0-9a-f]{8} is done \(event\)/);
  await first.stop('SIGINT');
  await (await watching()).stop('SIGTERM');
  assert.deepEqual(w.inside((h) => h.automation.runs({ workflowId: w.ids.Files })).map((r) => [r.trigger, r.status]), [['event', 'done']]);
});

test('the help and a new secret name both places that answer calls', async (t) => {
  const w = world(t, { Hook: { trigger: { on: 'webhook' } } });
  const help = (await w.cli('help')).text.replace(/\s+/g, ' ');
  assert.match(help, /calls only with 'serve', or in the app after “Listen for calls”/);
  assert.match((await w.cli('workflow', 'hook', 'hook')).text, /Send a POST with JSON to http:\/\/127\.0\.0\.1:<port of harness serve or of the app’s window>\/v1\/hooks\//);
});
