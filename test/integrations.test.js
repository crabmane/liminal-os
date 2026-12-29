'use strict';
// Enterprise District, phase 5b-3: the register of integrations. Each sentence comes from a record or
// from a local check made as it is shown. These tests pin what the owner relies on: the list asks
// nothing over the network and changes nothing, a check that fails is a sentence and never "works",
// a key is only "set" or "not set", and a record's text cannot forge a line. Agents are scripted
// fixtures or settings that are never called; the outside clients and the online machine are
// stand-in answers (there is no second machine).
const test = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { createHook } = require('node:async_hooks');
const { setTimeout: delay } = require('node:timers/promises');
const { Harness } = require('../src/harness');
const { register, STATES, PANELS } = require('../src/harness/integrations');
const { Presence, FILE } = require('../src/core/presence');
const { main } = require('../src/harness/cli');
const { tempDir } = require('./tempdir');

const LOCAL = ['files', 'git', 'schedules', 'watched', 'hooks', 'models-local', 'models-cloud', 'workers', 'clients', 'discord-status'];
const OUTSIDE = ['github', 'google-drive', 'gmail', 'google-calendar', 'discord-messages', 'notion', 'databases'];
const KEEP = [{ id: 'keep', kind: 'archive' }];
const HOUR = 3600 * 1000;
const POSIX = process.platform !== 'win32';

function world(t, dir = path.join(tempDir('integrations-'), 'world')) {
  const clock = { now: Date.parse('2026-12-29T10:00:00Z') }, h = new Harness(dir, { now: () => clock.now });
  t.after(() => { try { h.close(); } catch {} });
  const w = { h, dir, clock,
    list: (options) => register(h, options),
    of: (id, options) => register(h, options).find((x) => x.id === id),
    agent: (name, provider) => h.createAgent({ name, profession: 'Writer', provider }),
    // What "models check" records, without asking anything.
    answered: (a, target, ok) => h.events.transaction(() => h.events.append('provider.health', { provider: target[0], model: target[1], target: JSON.stringify(target), ok, ms: 1, message: 'Recorded by a test: HIDDEN_KEY_NAME.' }, { agentId: a.id })) };
  return w;
}
const everyone = (w) => { // one of everything, so that every check has something to read
  const { h } = w, projectId = h.createProject({ name: 'Garden' }).id;
  fs.mkdirSync(path.join(h.project(projectId).workspace, '.git'));
  h.automation.create({ name: 'Morning', projectId, steps: KEEP, schedule: { daily: '09:00' } });
  h.automation.create({ name: 'Notes', projectId, steps: KEEP, trigger: { on: 'file.changed', path: '.' } });
  const call = h.automation.create({ name: 'Bell', projectId, steps: KEEP, trigger: { on: 'webhook' } });
  h.automation.hookSecret(call.id);
  w.agent('Ada', { kind: 'ollama', model: 'small:local' });
  w.agent('Bob', { kind: 'openai-compatible', model: 'big', endpoint: 'https://models.example/v1', keyEnv: 'HIDDEN_KEY_NAME', remote: true });
  w.agent('Cid', { kind: 'claude-code' });
  w.agent('Sam', { kind: 'scripted', script: [{ say: 'Done.' }] });
  return projectId;
};

// Everything that opens a network handle in this process, seen where Node makes the handle, so it does
// not matter how a module got hold of net, http, https, tls or dns; and fetch, which starts later.
async function network(fn) {
  const seen = [], real = globalThis.fetch;
  const hook = createHook({ init(id, type) { if (/^(TCP|PIPE|UDP|TLS|HTTP|GETADDRINFO|GETNAMEINFO|QUERY|DNSCHANNEL)/.test(type)) seen.push(type); } });
  globalThis.fetch = (...args) => { seen.push('fetch'); return real(...args); };
  hook.enable();
  try { const value = await fn(); await delay(50); return { value, seen }; } finally { hook.disable(); globalThis.fetch = real; }
}

test('the list is fixed, each entry is one plain sentence, and what is not proven says what is missing', (t) => {
  const w = world(t);
  for (const fill of [() => {}, () => everyone(w)]) {
    fill();
    const list = w.list();
    assert.deepEqual(list.map((x) => x.id), [...LOCAL, ...OUTSIDE]);
    for (const x of list) {
      assert.deepEqual(Object.keys(x), ['id', 'name', 'group', 'state', 'now', 'blocker', 'where']);
      assert.ok(Object.hasOwn(STATES, x.state), x.id);
      assert.match(x.now, /^[A-Z1-9][^\n]*\.$/, x.id);
      assert.doesNotMatch(x.now, /[.!?] [A-Z]/, `${x.id}: one sentence`);
      assert.doesNotMatch(x.now + x.blocker, /—|undefined|null.|NaN|Infinity/, x.id);
      // It asked nobody, so it never says that something is connected.
      assert.doesNotMatch(x.now + x.blocker, /connected/i, x.id);
      if (x.state === 'works') assert.equal(x.blocker, null);
      if (x.state === 'off' || x.state === 'not_connected') assert.match(x.blocker, /^[A-Z].{10,}\.$/, x.id);
    }
  }
});

test('each outside service is not connected, names the account and the exact permission, and what works meanwhile', (t) => {
  const list = world(t).list(), of = Object.fromEntries(list.map((x) => [x.id, x]));
  assert.deepEqual(list.filter((x) => x.state === 'not_connected').map((x) => x.id), OUTSIDE);
  for (const id of OUTSIDE) {
    assert.match(of[id].now, /^This app sends nothing to .+ and reads nothing from it; meanwhile the .+\.$/);
    assert.match(of[id].blocker, / No part of this app can use them yet\.$/);
    assert.ok(of[id].now.includes(of[id].where.label), `${id} points to the panel it names`);
  }
  assert.match(of.github.blocker, /^Your own GitHub account, and a fine-grained personal access token or a GitHub App/);
  for (const id of ['google-drive', 'gmail', 'google-calendar']) assert.match(of[id].blocker, /^Your own Google account, an OAuth client registered in a Google Cloud project, and your consent for /);
  assert.match(of['discord-messages'].blocker, /webhook address of one channel or the bot token/);
  assert.match(of.notion.blocker, /internal integration token, and the pages you share/);
  assert.match(of.databases.blocker, /address of the server, an account there .+ and a driver/);
});

test('every “where” opens a panel the window has, under the name the window gives it', (t) => {
  const w = world(t), source = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'app.mjs'), 'utf8');
  const captions = Object.fromEntries([.../^const captions=\{(.+)\};$/m.exec(source)[1].matchAll(/(\w+):'([^']+)'/g)].map((m) => [m[1], m[2]]));
  for (const x of w.list()) if (x.where) assert.equal(captions[x.where.panel]?.split(' · ')[0], x.where.label, x.id);
  // The entry about outside clients points to their own page, and to none in a build without that part.
  assert.deepEqual(w.of('clients').where, { panel: 'comms', label: PANELS.comms });
  w.h.comms = undefined;
  assert.equal(w.of('clients').where, null);
});

test('reading the list, here and from the command line, reaches no network', async (t) => {
  // The watch itself is proven first: each way out is seen, whoever makes the call.
  const server = http.createServer((q, r) => r.end('ok')); // on this computer only
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const { port } = server.address();
  const ways = { net: () => new Promise((done) => net.connect(port, '127.0.0.1').on('close', done).on('connect', function () { this.destroy(); })),
    http: () => new Promise((done) => http.get({ port, host: '127.0.0.1', agent: false }, (r) => r.resume().on('end', done))),
    pipe: () => new Promise((done) => net.connect(path.join(tempDir('integrations-pipe-'), 'none')).on('error', done)),
    dns: () => new Promise((done) => dns.lookup('localhost', done)), resolver: () => { new dns.Resolver().cancel(); },
    fetch: async () => { await (await fetch(`http://127.0.0.1:${port}/`)).text(); } };
  for (const [name, go] of Object.entries(ways)) assert.notDeepEqual((await network(go)).seen, [], name);

  const w = world(t), env = { HIDDEN_KEY_NAME: 'k' };
  everyone(w);
  const idle = new Presence({ dir: tempDir('integrations-presence-'), env: {} });
  let r = await network(() => w.list({ env, hooks: { listening: false, port: null }, presence: idle.view() }));
  assert.equal(r.value.length, 17);
  assert.deepEqual(r.seen, []);
  w.h.close();
  for (const args of [[], ['--json']]) {
    r = await network(() => main(['integrations', ...args, '--dir', w.dir], () => {}));
    assert.equal(r.value, 0);
    assert.deepEqual(r.seen, []);
  }
});

test('reading the list changes no record and no file', (t) => {
  const w = world(t);
  everyone(w);
  const files = () => fs.readdirSync(w.dir, { recursive: true }).sort().map((f) => { const s = fs.statSync(path.join(w.dir, f)); return [f, s.isDirectory() ? null : s.size, s.mtimeMs]; });
  const changes = () => w.h.get('SELECT total_changes() n').n;
  const before = [files(), changes()];
  assert.deepEqual(w.list(), w.list());
  assert.deepEqual([files(), changes()], before);
});

test('project folders: each is opened as it is counted, and one that is gone is named', (t) => {
  const w = world(t), { h } = w;
  assert.equal(w.of('files').state, 'ready');
  const ids = ['Garden', 'Harbor'].map((name) => h.createProject({ name }).id);
  let x = w.of('files');
  assert.equal(x.state, 'works');
  assert.equal(x.now, '2 projects have folders of their own on this computer, and every one can be opened.');
  fs.rmSync(h.project(ids[1]).workspace, { recursive: true });
  x = w.of('files');
  assert.deepEqual([x.state, x.now, x.blocker], ['ready', '1 of 2 project folders can be opened.', 'The folder of “Harbor”. It is missing or cannot be opened.']);
  // A folder that may not be read is not counted as one that opens (stubbed, so that it holds for root too).
  const real = fs.accessSync, closed = h.project(ids[0]).workspace;
  fs.mkdirSync(h.project(ids[1]).workspace);
  assert.equal(w.of('files').state, 'works');
  fs.accessSync = (p, ...rest) => { if (p === closed) throw Object.assign(Error('no'), { code: 'EACCES' }); return real(p, ...rest); };
  try { x = w.of('files'); } finally { fs.accessSync = real; }
  assert.deepEqual([x.state, x.blocker], ['ready', 'The folder of “Garden”. It is missing or cannot be opened.']);
  fs.rmSync(h.project(ids[1]).workspace, { recursive: true });
  // A folder kept elsewhere behind a link opens here as it does for the tools; a link to nothing does not.
  const elsewhere = tempDir('integrations-elsewhere-'), link = h.project(ids[1]).workspace;
  fs.symlinkSync(elsewhere, link, 'junction');
  assert.equal(w.of('files').state, 'works');
  fs.rmSync(elsewhere, { recursive: true });
  assert.match(w.of('files').blocker, /“Harbor”/);
  fs.unlinkSync(link);
  // A file in its place is not a folder, and a stored folder name this app never makes is not opened.
  fs.writeFileSync(h.project(ids[1]).workspace, 'x', { mode: 0o755 });
  h.run('UPDATE projects SET folder=? WHERE id=?', '../..', ids[0]);
  x = w.of('files');
  assert.deepEqual([x.state, x.now, x.blocker], ['off', 'No project folder can be opened.', 'The folder of “Garden”, “Harbor”. It is missing or cannot be opened.']);
});

test('Git works only when Git itself answered and a project has a repository', { skip: !POSIX && 'the stand-in Git is a shell script' }, (t) => {
  const w = world(t), { h } = w, bin = tempDir('integrations-bin-'), had = process.env.PATH;
  t.after(() => { process.env.PATH = had; });
  const git = (script) => { fs.rmSync(path.join(bin, 'git'), { force: true }); if (script) fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho "$*" >> "$0.log"\n${script}\n`, { mode: 0o755 }); };
  process.env.PATH = bin;
  const project = h.project(h.createProject({ name: 'Garden' }).id);
  assert.deepEqual([w.of('git').state, w.of('git').now], ['off', 'Git was not found on this computer.']);
  git('[ "$*" = "--version" ] && [ -z "$GIT_DIR" ] && echo "git version 9.8.7"');
  assert.deepEqual([w.of('git').state, w.of('git').now], ['ready', 'Git 9.8.7 answered, and no project has a repository yet.']);
  fs.mkdirSync(path.join(project.workspace, '.git'));
  const x = w.of('git');
  assert.deepEqual([x.state, x.now], ['works', 'Git 9.8.7 answered, and 1 project has a .git folder; this app never pushes to or fetches from another computer.']);
  assert.doesNotMatch(x.now, /repository/, 'the folder is empty: that Git takes it for a repository was not asked, so it is not said');
  // Found is not enough: a Git that fails, says something else or never ends is not working.
  for (const script of ['echo "git version 9.8.7"; exit 1', 'echo hello', '/bin/sleep 8; echo "git version 9.8.7"']) {
    git(script); w.clock.now += 60000; // an answer is kept for a minute
    const y = w.of('git');
    assert.deepEqual([y.state, y.now], ['off', 'Git was found on this computer, but did not answer when asked for its version.'], script);
  }
  // It is asked for its version and for nothing else, so it reaches no other computer either.
  assert.deepEqual([...new Set(fs.readFileSync(path.join(bin, 'git.log'), 'utf8').trim().split('\n'))], ['--version']);
});

test('schedules and watched folders: a look within the last minute works, an older one or a problem does not', (t) => {
  const w = world(t), { h, clock } = w, projectId = h.createProject({ name: 'Garden' }).id;
  assert.deepEqual([w.of('schedules').state, w.of('watched').state], ['off', 'off']);
  const plan = h.automation.create({ name: 'Morning', projectId, steps: KEEP, schedule: { daily: '09:00' } });
  const next = new Date(h.automation.get(plan.id).nextRunAt).toISOString().slice(0, 16).replace('T', ' ');
  assert.equal(w.of('schedules').state, 'ready');
  assert.ok(w.of('schedules').now.startsWith(`1 workflow is on a schedule and the next is due at ${next} UTC; a schedule starts something only while the app, `));
  const watch = h.automation.create({ name: 'Notes', projectId, steps: KEEP, trigger: { on: 'file.changed', path: '.' } });
  let x = w.of('watched');
  assert.deepEqual([x.state, x.now], ['ready', '1 workflow watches a folder or a repository, and none has looked yet.']);
  h.automation.tick();
  x = w.of('watched');
  assert.deepEqual([x.state, x.now], ['works', '1 workflow watches a folder or a repository, and the last look was at 2026-12-29 10:00 UTC.']);
  clock.now += 61 * 1000;
  x = w.of('watched');
  assert.deepEqual([x.state, x.blocker.split('.')[0]], ['ready', 'A look in the last minute']);
  clock.now -= 2 * 61 * 1000; // a clock set back: a look in the future proves nothing
  assert.equal(w.of('watched').state, 'ready');
  clock.now += 61 * 1000;
  h.run('UPDATE workflow_watch SET problem=? WHERE workflow_id=?', 'The folder is not there.', watch.id);
  assert.deepEqual([w.of('watched').state, w.of('watched').blocker], ['ready', '“Notes”: The folder is not there.']);
  clock.now += 48 * HOUR;
  assert.match(w.of('schedules').now, /and one has been due since /);
  for (const id of [plan.id, watch.id]) h.automation.update(id, { enabled: false });
  assert.equal(w.of('schedules').now, '1 workflow has a schedule, but is switched off.');
  assert.equal(w.of('watched').now, '1 workflow watches a folder or a repository, but is switched off.');
  assert.deepEqual([w.of('schedules').state, w.of('watched').state], ['off', 'off']);
});

test('web hooks: listening is said only when the window says so', (t) => {
  const w = world(t), { h } = w, projectId = h.createProject({ name: 'Garden' }).id, open = { hooks: { listening: true, port: 4711 } };
  assert.deepEqual([w.of('hooks').state, w.of('hooks').now], ['off', 'No workflow takes a call.']);
  assert.equal(w.of('hooks', open).state, 'off');
  const call = h.automation.create({ name: 'Bell', projectId, steps: KEEP, trigger: { on: 'webhook' } });
  assert.equal(w.of('hooks', open).state, 'off', 'without a secret every call is refused');
  h.automation.hookSecret(call.id);
  assert.deepEqual([w.of('hooks').state, w.of('hooks').now], ['ready', '1 workflow takes a call with a secret of its own; whether anything listens now is not known from here.']);
  assert.deepEqual([w.of('hooks', { hooks: { listening: false, port: null } }).state, w.of('hooks', { hooks: { listening: false, port: null } }).now], ['ready', '1 workflow takes a call with a secret of its own, but the window is not listening.']);
  assert.deepEqual([w.of('hooks', open).state, w.of('hooks', open).now], ['works', '1 workflow takes a call with a secret of its own, and the window listens on port 4711 of this computer.']);
});

test('a key is only set or not set: its value and its variable’s name are nowhere in the list', async (t) => {
  const w = world(t), SECRET = 'sk-' + 'q'.repeat(30), cloud = { kind: 'openai-compatible', model: 'big', endpoint: 'https://models.example/v1', keyEnv: 'HIDDEN_KEY_NAME', remote: true };
  const bob = w.agent('Bob', cloud);
  w.agent('Eve', { ...cloud, model: 'small' });
  w.answered(bob, ['openai-compatible', 'big', 'https://models.example/v1'], 'no'); // its recorded message has the name in it
  const list = (env) => { const all = w.list({ env }); assert.doesNotMatch(JSON.stringify(all), /HIDDEN_KEY_NAME|sk-q/); return all.find((x) => x.id === 'models-cloud'); };
  let x = list({ HIDDEN_KEY_NAME: SECRET });
  assert.deepEqual([x.state, x.now], ['ready', '2 agents use 2 models at a service on the internet; by the record up to 2026-12-29 10:00 UTC, 1 could not be reached, 1 not asked yet; 2 of 2 keys are set in the environment.']);
  x = list({});
  assert.equal(x.state, 'off');
  assert.match(x.now, /; 0 of 2 keys are set in the environment\.$/);
  assert.equal(x.blocker, 'The key of 2 models. Its environment variable was not set when this was started, so nothing is sent there.');
  w.h.close();
  process.env.HIDDEN_KEY_NAME = SECRET;
  t.after(() => { delete process.env.HIDDEN_KEY_NAME; });
  for (const args of [[], ['--json']]) {
    const lines = [];
    await main(['integrations', ...args, '--dir', w.dir], (l) => lines.push(l));
    assert.match(lines.join('\n'), /2 of 2 keys are set in the environment/);
    assert.doesNotMatch(lines.join('\n'), /HIDDEN_KEY_NAME|sk-q/);
  }
});

test('models: the record is quoted with its time, a script is labelled, and nothing recorded reads as working now', (t) => {
  const w = world(t), here = () => w.of('models-local');
  assert.deepEqual([here().state, here().now], ['off', 'No agent uses a model on this computer.']);
  w.agent('Sam', { kind: 'scripted', script: [{ say: 'Done.' }] });
  assert.deepEqual([here().state, here().now], ['off', 'No agent uses a model on this computer; 1 agent follows a script: scripted (not AI).']);
  const ada = w.agent('Ada', { kind: 'ollama', model: 'small:local' }), target = ['ollama', 'small:local', 'http://127.0.0.1:11434'];
  assert.equal(here().now, '1 agent uses 1 model on this computer; none has been asked yet whether it can be reached; 1 agent follows a script: scripted (not AI).');
  w.answered(ada, target, 'yes');
  assert.equal(here().state, 'ready', 'an answer on record is not a check made now');
  assert.match(here().now, /; by the record up to 2026-12-29 10:00 UTC, 1 could be reached; /);
  assert.equal(here().blocker, null);
  w.clock.now += HOUR;
  w.answered(ada, target, 'no');
  assert.match(here().now, /up to 2026-12-29 11:00 UTC, 1 could not be reached; /);
  assert.equal(here().blocker, 'An answer from 1 model. Start its server, then check it again in the Model Lab.');
  w.h.run('UPDATE agents SET provider=? WHERE id=?', '{"kind":"nonsense"}', ada.id);
  assert.deepEqual([here().state, here().blocker], ['off', '1 model setting this build does not accept. The Model Lab says why.']);
  w.agent('Cid', { kind: 'claude-code' });
  assert.match(w.of('models-cloud').now, /; the sign-in of Claude Code was not checked\.$/);
  assert.equal(w.of('models-cloud').state, 'ready');
});

test('workers: only a machine that is online now works', async (t) => {
  const w = world(t), { h } = w;
  assert.deepEqual([w.of('workers').state, w.of('workers').now], ['off', 'The link to your other machines is off, and no machine is enrolled.']);
  await h.workers.listen({ host: '127.0.0.1', port: 0 });
  assert.deepEqual([w.of('workers').state, w.of('workers').now], ['ready', 'The link to your other machines is open, no machine is enrolled and none is online.']);
  await h.workers.unlisten({ forget: false });
  assert.match(w.of('workers').now, /is left on but is not open in this process/);
  assert.equal(w.of('workers').state, 'ready');
  h.workers.status = () => ({ listening: true, saved: {}, online: 1, enrolled: 2 }); // a stand-in for a machine that is online
  assert.deepEqual([w.of('workers').state, w.of('workers').now], ['works', 'The link to your other machines is open, and 1 of 2 enrolled is online.']);
});

test('Git is asked for its version once a minute at most, also when it did not answer', { skip: !POSIX && 'the stand-in Git is a shell script' }, (t) => {
  const w = world(t), bin = tempDir('integrations-asked-'), had = process.env.PATH, asked = () => fs.readFileSync(path.join(bin, 'git.log'), 'utf8').trim().split('\n').length;
  t.after(() => { process.env.PATH = had; });
  const git = (script) => fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho "$*" >> "$0.log"\n${script}\n`, { mode: 0o755 });
  process.env.PATH = bin;
  git('exit 1');
  for (let i = 0; i < 3; i++) assert.equal(w.of('git').now, 'Git was found on this computer, but did not answer when asked for its version.');
  assert.equal(asked(), 1, 'the page is drawn again on every live event, and one that hangs would stop the app each time');
  git('echo "git version 9.8.7"');
  w.clock.now += 59999; assert.equal(w.of('git').state, 'off'); assert.equal(asked(), 1);
  w.clock.now += 1;
  for (let i = 0; i < 3; i++) assert.match(w.of('git').now, /^Git 9\.8\.7 answered/);
  assert.equal(asked(), 2);
  // A clock that was set back keeps no answer longer, and another world asks for itself.
  w.clock.now -= HOUR; w.of('git'); assert.equal(asked(), 3);
  world(t).of('git'); assert.equal(asked(), 4);
});

test('an access that is refused because the clock was set back is not called over', (t) => {
  const w = world(t), { h, clock } = w, now = () => [w.of('clients').state, w.of('clients').now, w.of('clients').blocker ?? null], real = clock.now;
  const make = () => h.comms.create({ name: 'Desk', capabilities: ['projects.read'], allProjects: true }).grant.id, first = make();
  clock.now = real - 10 * 60000;
  assert.deepEqual(now(), ['off', '1 access that you gave to an outside AI client is refused for now.', 'The right time on this computer. Its clock was set back to before the access was given or last tried.']);
  make();
  assert.equal(now()[1], '1 outside AI client has access to this world that you gave, and none has tried it yet; 1 more is refused for now.');
  clock.now = real; h.comms.revoke(first);
  assert.equal(now()[1], '1 outside AI client has access to this world that you gave, and none has tried it yet.');
});

test('outside AI clients: off without that part, and only access that is live is counted', (t) => {
  const w = world(t), { h } = w, at = Date.parse('2026-12-28T08:30:00Z');
  assert.deepEqual([w.of('clients').state, w.of('clients').now], ['off', 'No outside AI client has access to this world.']);
  h.comms = undefined;
  assert.deepEqual([w.of('clients').state, w.of('clients').now], ['off', 'This build has no part that gives an outside AI client access to this world.']);
  const grant = (live, lastUsedAt = null) => ({ id: 'g', name: 'Client', live, lastUsedAt });
  h.comms = { grants: () => [grant(false, at + HOUR)] };
  assert.deepEqual([w.of('clients').state, w.of('clients').now], ['off', 'No outside AI client has access to this world; 1 earlier access is over.']);
  h.comms = { grants: () => [grant(false, at + HOUR), grant(true), grant(true, at)] };
  assert.deepEqual([w.of('clients').state, w.of('clients').now], ['ready', '2 outside AI clients have access to this world that you gave, and the last try was at 2026-12-28 08:30 UTC.']);
  h.comms = { grants: () => [grant(true)] };
  assert.equal(w.of('clients').now, '1 outside AI client has access to this world that you gave, and none has tried it yet.');
});

test('Discord status: what it shares, whether it is on, and never that Discord took it unless it did', (t) => {
  const app = tempDir('integrations-app-'), id = { LIMINAL_DISCORD_APPLICATION_ID: '123456789012345678' }, of = (w, options) => { const x = w.of('discord-status', options); return [x.state, x.now]; };
  const w = world(t, path.join(app, 'harness')), other = world(t, path.join(app, '.multiverse', 'w1', 'harness')), loose = world(t);
  assert.deepEqual(of(w, { env: {} }), ['off', 'This build has no Discord application ID, so its status cannot be turned on and nothing is shared.']);
  assert.deepEqual(of(w, { env: id }), ['off', 'Its switch is off, so nothing is shared with Discord.']);
  fs.writeFileSync(path.join(app, FILE), JSON.stringify({ on: true, world: true }));
  const on = 'It is switched on and shares only “Has the app open” and, in the built-in world, “World: Closing Shift” while the window is open';
  for (const x of [w, other]) assert.deepEqual(of(x, { env: id }), ['ready', on + '; whether Discord took it is not known from here.']);
  fs.writeFileSync(path.join(path.dirname(loose.dir), FILE), JSON.stringify({ on: true, world: true }));
  assert.equal(of(loose, { env: id })[0], 'off', 'a folder that is not a window’s world has no switch');
  assert.equal(of(w, { env: {} })[0], 'off');
  const view = (state, on = true) => ({ env: {}, presence: { prefs: { on, world: false }, available: true, state } });
  assert.deepEqual(of(w, view('shown')), ['works', 'The Discord app on this computer took the status, which shares only “Has the app open”.']);
  for (const [state, end] of [['waiting', ', but the Discord app was not found.'], ['refused', ', but Discord did not take it.'], ['connecting', '; whether Discord took it is not known from here.']])
    assert.deepEqual(of(w, view(state)), ['ready', 'It is switched on and shares only “Has the app open” while the window is open' + end]);
  assert.equal(of(w, view('off', false))[0], 'off');
  assert.equal(of(w, { env: id, presence: new Presence({ dir: app, env: {} }).view() })[0], 'off', 'the window’s own answer comes first');
});

test('a check that fails is a sentence about its own entry: it never stops the list and never reads as working', (t) => {
  const w = world(t), { h } = w;
  everyone(w);
  h.comms = { grants: () => [] };
  const boom = () => { throw Object.assign(Error('the value sk-qqqq is bad'), { code: 'EIO' }); };
  const SENTENCE = 'This could not be looked up, so nothing is claimed about it.';
  const broken = { files: [h, 'all'], git: [h.dev, 'gitExe'], schedules: [h.automation, 'list'], hooks: [h.automation, 'hooksListening'], watched: [h.automation, 'watch'],
    'models-local': [h.models, 'routes'], 'models-cloud': [h.models, 'routes'], workers: [h.workers, 'status'], clients: [h.comms, 'grants'] };
  const good = w.list();
  assert.ok(good.every((x) => x.now !== SENTENCE));
  for (const [id, [owner, name]] of Object.entries(broken)) {
    const own = Object.hasOwn(owner, name), real = owner[name];
    owner[name] = boom;
    let list;
    try { list = w.list(); } finally { if (own) owner[name] = real; else delete owner[name]; }
    assert.equal(list.length, good.length);
    const x = list.find((y) => y.id === id);
    assert.deepEqual([x.state, x.now, x.blocker], ['off', SENTENCE, 'A check that works. This one failed (EIO).'], id);
    assert.doesNotMatch(JSON.stringify(list), /sk-q/, 'the error’s own words stay out');
    for (const y of list) assert.ok(y.now === SENTENCE ? y.state === 'off' : JSON.stringify(y) === JSON.stringify(good.find((z) => z.id === y.id)), `${id} left ${y.id} alone`);
  }
  // Parts that a build does not have are said to be missing, not guessed at.
  h.automation = undefined;
  for (const id of ['schedules', 'watched', 'hooks']) { const x = w.of(id); assert.deepEqual([x.state, x.where], ['off', null]); assert.match(x.now, /^This build /); }
});

test('the command prints the same list, and a record’s text cannot forge a line of it', async (t) => {
  const w = world(t), { h } = w, project = h.createProject({ name: 'Garden' });
  fs.rmSync(project.workspace, { recursive: true });
  h.run('UPDATE projects SET name=? WHERE id=?', 'X\n  GitHub   works here\u001b[2J\u202e' + 'y'.repeat(100), project.id);
  const blocker = w.of('files').blocker;
  assert.ok(!blocker.includes('\n') && blocker.length < 130, 'one line, cut short');
  h.close();
  const cli = async (...args) => { const lines = []; const code = await main(['integrations', ...args, '--dir', w.dir], (l) => lines.push(String(l))); assert.equal(code, 0); return lines; };
  const lines = await cli(), list = JSON.parse((await cli('--json')).join('\n'));
  assert.deepEqual(list.map((x) => x.id), [...LOCAL, ...OUTSIDE]);
  assert.equal(lines.filter((l) => /^ {2}GitHub/.test(l)).length, 1);
  assert.ok(lines.every((l) => !/[\n\u001b\u202e]/.test(l)));
  assert.ok(lines.some((l) => l.includes('\\u{1b}[2J\\u{202e}')), 'a control character is shown as its code');
  for (const x of list) assert.ok(lines.includes(`  ${x.name.padEnd(34)} ${STATES[x.state]}`), x.id);
  assert.deepEqual(lines.filter((l) => /^\S.*:$/.test(l)), ['On this computer:', 'Models and machines:', 'Other programs:', 'Outside services:']);
  assert.equal(lines.at(-1), 'Worked out just now from this world’s records and this computer. Nothing was asked over the network.');
  await assert.rejects(main(['integrations', 'github', '--dir', w.dir], () => {}), /Use: integrations \[--json\]/);
  const help = []; await main(['help'], (l) => help.push(l));
  assert.match(help.join('\n'), /^ {2}integrations \[--json\]/m);
});
