'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const display = require('../src/core/display');
const cityPrefs = require('../src/core/city-prefs');
const profiles = require('../src/core/profiles');
const { profileActions } = require('../src/desktop/profile-api');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { HarnessHub } = require('../src/harness/desktop');
const { removeLater } = require('./tempdir');

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-profiles-')); removeLater(d); return d; };
const WINDOW = () => profiles.PROFILES.filter((p) => p.id !== 'headless');

// The desktop actions over the real files and checkers, as main.js wires them.
function desk(t, { lowPower = false, facts = {} } = {}) {
  const dir = tmp(t), applied = [];
  let shown = display.load(dir), city = cityPrefs.load(dir);
  const { actions, tasks } = profileActions({
    dir, lowPower, facts: async () => facts, setConcurrency: (n) => applied.push(n),
    display: { get: () => shown, set: (change) => { shown = display.save(dir, display.merge(shown, change, lowPower)); } },
    city: { get: () => city, set: (change) => { city = cityPrefs.save(dir, cityPrefs.merge(city, change)); } },
  });
  return { dir, actions, tasks, applied, display: () => display.load(dir), city: () => cityPrefs.load(dir), change: (c) => { shown = display.save(dir, display.merge(shown, c)); } };
}

test('there are eight profiles, and every value of every one is accepted by the real checkers', () => {
  assert.deepEqual(profiles.PROFILES.map((p) => p.id), ['ultra-low-power', 'raspberry-pi', 'integrated', 'balanced', 'gaming', 'workstation', 'cinematic', 'headless']);
  for (const p of WINDOW()) {
    const d = display.normalize(p.display), c = cityPrefs.merge(cityPrefs.DEFAULTS, p.city);
    for (const [k, v] of Object.entries(p.display)) assert.equal(d[k], v, `${p.id} ${k}`);
    for (const [k, v] of Object.entries(p.city)) assert.equal(c[k], v, `${p.id} ${k}`);
    assert.ok(Number.isInteger(p.tasks) && p.tasks >= 1 && p.tasks <= 8, p.id);
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.display) && Object.isFrozen(p.city));
    assert.ok(p.line && !p.line.includes('\n'));
  }
  assert.match(profiles.PROFILES.at(-1).line, /npm run harness -- run --watch/);
});

test('applying a profile and reading the files back gives the same profile', async (t) => {
  const d = desk(t);
  assert.equal((await d.actions.profileGet()).current, 'balanced', 'a new install is the balanced profile');
  for (const p of WINDOW()) {
    await d.actions.profileSet(p.id);
    assert.equal(profiles.profileOf({ display: d.display(), city: d.city(), tasks: profiles.loadTasks(d.dir).tasks }), p.id);
    assert.equal((await d.actions.profileGet()).current, p.id);
    assert.equal(d.applied.at(-1) ?? 2, p.tasks);
  }
  d.change({ effects: 'low' });
  assert.equal((await d.actions.profileGet()).current, 'custom');
});

test('a profile never touches motion, size, light, sound, pins, the graphics card or the screensaver', async (t) => {
  const d = desk(t);
  d.change({ motion: 'reduce', scale: 150, lighting: 'dusk', gpu: 'off', idleMinutes: 1, desktopPins: [display.DESKTOP_APP_IDS[0]], sound: { on: true, volume: 20 } });
  const before = d.display(), keys = d.city().keys;
  for (const p of WINDOW()) {
    await d.actions.profileSet(p.id);
    const { effects, map, ...rest } = d.display(), { effects: e, map: m, ...was } = before;
    assert.deepEqual(rest, was, p.id);
    assert.deepEqual(d.city().keys, keys);
  }
});

test('headless is never applied to a window, and a low-power session applies nothing', async (t) => {
  const d = desk(t);
  await assert.rejects(async () => d.actions.profileSet('headless'), /run --watch/);
  await assert.rejects(async () => d.actions.profileSet('nonsense'), /Choose a profile/);
  assert.equal(fs.existsSync(path.join(d.dir, 'display.json')), false);
  const low = desk(t, { lowPower: true });
  await assert.rejects(async () => low.actions.profileSet('cinematic'), /low-power session/);
  assert.equal(fs.existsSync(path.join(low.dir, 'city-view.json')), false);
});

test('a profile says what it changed and can be undone once, keeping later comfort choices', async (t) => {
  const d = desk(t);
  const done = await d.actions.profileSet('ultra-low-power');
  assert.ok(done.changed.includes('Effects: Full to Low'), done.changed.join('; '));
  assert.ok(done.changed.includes('Agent tasks at once: 2 to 1'));
  assert.equal(done.view.undo, true);
  d.change({ motion: 'reduce' });
  const back = await d.actions.profileUndo();
  assert.equal(back.view.current, 'balanced');
  assert.equal(back.view.undo, false);
  assert.equal(d.display().motion, 'reduce');
  assert.equal(d.applied.at(-1), 2);
  await assert.rejects(async () => d.actions.profileUndo(), /nothing to undo/);
});

test('tasks at once: a checked file of its own, 1 to 8, and a damaged one is left alone and said so', async (t) => {
  const d = desk(t), file = path.join(d.dir, profiles.TASKS_FILE);
  assert.deepEqual(profiles.loadTasks(d.dir), { tasks: 2, damaged: false });
  await d.actions.tasksSet(5);
  assert.deepEqual(profiles.loadTasks(d.dir), { tasks: 5, damaged: false });
  assert.equal(d.tasks(), 5);
  for (const bad of [0, 9, 2.5, '3', null]) await assert.rejects(async () => d.actions.tasksSet(bad), /1 to 8/);
  for (const text of ['{"tasks":40}', 'not json', ' '.repeat(5000)]) {
    fs.writeFileSync(file, text);
    assert.deepEqual(profiles.loadTasks(d.dir), { tasks: 2, damaged: true });
    assert.equal((await d.actions.profileGet()).damaged, true);
    await assert.rejects(async () => d.actions.profileSet('workstation'), /damaged/);
    assert.equal(fs.readFileSync(file, 'utf8'), text);
    assert.equal(d.city().preset, 'auto', 'nothing was half applied');
  }
});

test('the recommendation comes from the readings, says why, and says when graphics memory is unknown', () => {
  const pc = { cards: [], cpus: 8, totalMB: 16000, platform: 'linux', arch: 'x64', lowPower: false, softwareRenderer: false };
  const card = (vendor, totalMB) => ({ vendor, totalMB });
  const of = (more) => profiles.recommend({ ...pc, ...more });
  assert.equal(of({ lowPower: true }).id, 'ultra-low-power');
  assert.equal(of({ arch: 'arm64', totalMB: 7900 }).id, 'raspberry-pi');
  assert.equal(of({ softwareRenderer: true }).id, 'ultra-low-power');
  assert.equal(of({ totalMB: 2000 }).id, 'ultra-low-power');
  assert.equal(of({ cards: [card('NVIDIA', 24576)], cpus: 32, totalMB: 65000 }).id, 'workstation');
  assert.equal(of({ cards: [card('NVIDIA', 8192)] }).id, 'gaming');
  assert.match(of({ cards: [card('NVIDIA', 8192)] }).reason, /8 GB of graphics memory/);
  assert.equal(of({ cards: [card('AMD', 512)] }).id, 'integrated');
  assert.equal(of({ cards: [card('Intel', null)] }).id, 'integrated');
  for (const vendor of ['Intel', 'NVIDIA']) assert.match(of({ cards: [card(vendor, null)] }).reason, /memory is not reported/);
  assert.equal(of({ cards: [card('NVIDIA', null)] }).id, 'balanced');
  assert.equal(of({}).id, 'balanced');
  assert.match(of({}).reason, /No graphics card was reported/);
});

test('looking at the page never applies the recommendation', async (t) => {
  const d = desk(t, { facts: { cards: [], cpus: 2, totalMB: 2000, platform: 'linux', arch: 'x64' } });
  assert.equal((await d.actions.profileGet()).recommendation.id, 'ultra-low-power');
  assert.equal(fs.existsSync(path.join(d.dir, 'display.json')), false);
  assert.deepEqual(d.applied, []);
});

test('a new limit reaches new and open runners, and lowering it cancels nothing', async (t) => {
  const h = new Harness(tmp(t));
  const waiting = [];
  const chat = (_c, { signal }) => new Promise((resolve) => waiting.push({ signal, finish: () => resolve({ content: 'done', toolCalls: [], usage: { input: 1, output: 1 } }) }));
  const r = new Runner(h, { concurrency: 2, chat });
  t.after(() => { r.close(); h.close(); });
  const project = h.createProject({ name: 'Garden' });
  for (const name of ['A', 'B', 'C']) {
    const agent = h.createAgent({ name, profession: 'Engineer', provider: { kind: 'ollama', model: 'qwen3' } });
    h.createTask({ agentId: agent.id, projectId: project.id, title: name, goal: 'Say done' });
  }
  const until = async (n) => { for (let i = 0; i < 400 && waiting.length < n; i++) await new Promise((ok) => setTimeout(ok, 5)); };
  assert.equal(r.start(), true);
  await until(2);
  r.setConcurrency(1);
  assert.equal(r.status().running.length, 2);
  assert.ok(waiting.every((w) => !w.signal.aborted));
  r.setConcurrency(3);
  await until(3);
  assert.equal(r.status().running.length, 3);
  waiting.forEach((w) => w.finish());

  const hub = new HarnessHub({});
  t.after(() => hub.closeAll());
  const open = hub.open('one', tmp(t)).runner;
  assert.equal(open.concurrency, 2);
  hub.setConcurrency(6);
  assert.equal(open.concurrency, 6);
  assert.equal(hub.open('two', tmp(t)).runner.concurrency, 6);
});
