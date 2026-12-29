import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tempdir from './tempdir.js';
import { parseHTML } from 'linkedom';
import { HarnessHub } from '../src/harness/desktop.js';
import { automationPanel, howItStarts, scheduleFrom, schedulePicks } from '../src/ui/automation-panel.mjs';
import { keepGlobals, useDocument } from './dom.mjs';

const { removeLater } = tempdir;

// What starts a workflow, from the window. The harness is real; its clock is moved by hand, so no
// test waits for a look. A workflow here is one archive station: such a run is over as it starts.
const T0 = Date.UTC(2027, 0, 20, 12);
const heard = (s) => String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const KEEP = [{ id: 'keep', kind: 'archive' }];

// Picks an option the way a person does: linkedom keeps the choice in the option's own mark.
function choose(document, el, value) {
  el.querySelector('option[selected]')?.removeAttribute('selected');
  el.querySelector(`option[value="${value}"]`).selected = true;
  el.dispatchEvent(new document.defaultView.Event('change'));
}

// The page drawn by its own module into a document. Only the page helpers are the test's own, so a
// press goes to the real action, and a draw replaces the section before it as the window's does.
// Every draw checks that no two controls are heard the same.
function stage(t, prefix) {
  const root = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); });
  const api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness } = hub.open('w', root, { paused: true });
  const clock = { now: T0 };
  harness.now = () => clock.now;
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  useDocument(t, document);
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [k, v] of Object.entries(attrs ?? {})) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
    return el;
  };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const said = [];
  const ctx = { node, row: group, box: group, text: (s) => node('p', s), say: (m) => { said.push(m); },
    call: async (name, ...args) => { assert.ok(Object.hasOwn(api, name) && args.length <= 3, name); return api[name](...args); },
    act: async (fn) => { try { await fn(); } catch (e) { said.push('Refused: ' + e.message); } },
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', () => { b.done = fn(); }); return b; } };
  const project = api.harnessProjectCreate({ name: 'Garden' }), workspace = harness.project(project.id).workspace;
  harness.createAgent({ name: 'Ada', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'Seen.' }] } });
  const s = { api, harness, clock, said, document, project, workspace, el: null,
    async draw() {
      s.el = await automationPanel(ctx);
      document.body.replaceChildren(s.el);
      const names = [...s.el.querySelectorAll('button, summary, select, input, textarea, [role="button"]')].map((x) => heard(x.getAttribute('aria-label') ?? x.textContent));
      assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'no two controls on the page are heard the same');
      return s.el;
    },
    control: (name) => { const all = [...s.el.querySelectorAll('button, select, input, textarea')].filter((x) => (x.getAttribute('aria-label') ?? x.textContent) === name); assert.equal(all.length, 1, name); return all[0]; },
    async press(name) { const b = s.control(name); b.dispatchEvent(new document.defaultView.Event('click')); await b.done; return s.draw(); },
    pick: (name, value) => choose(document, s.control(name), value),
    type: (name, value) => { const f = s.control(name); f.value = value; f.dispatchEvent(new document.defaultView.Event('input')); },
    value: (name) => { const f = s.control(name); return f.tagName === 'SELECT' ? f.querySelector('option[selected]').getAttribute('value') : f.value ?? f.getAttribute('value'); },
    // The fields a person can see beside a choice: those not hidden. That the mark hides them is the
    // style sheet's doing, which the first test that reads these fields checks too.
    fields: (...names) => names.filter((n) => !s.control(n).closest('label').hasAttribute('hidden')),
    make: async (name, extra = {}) => { clock.now += 5; return harness.automation.create({ name, projectId: project.id, steps: KEEP, ...extra }); },
    turn: (ms = 15000) => { clock.now += ms; for (let i = 0; i < 5; i++) harness.automation.tick(); },
    runs: (id) => harness.automation.runs({ workflowId: id }).length,
    text: (sel) => s.el.querySelector(sel).textContent };
  return s;
}

test('weekly and monthly are cron schedules this page writes and reads back, and any other cron stays as written', () => {
  const weekly = { how: 'weekly', time: '09:05', weekday: '0', monthday: '1' }, monthly = { how: 'monthly', time: '23:00', weekday: '1', monthday: '31' };
  assert.deepEqual(scheduleFrom(weekly), { cron: '5 9 * * 0' });
  assert.deepEqual(scheduleFrom(monthly), { cron: '0 23 31 * *' });
  for (const p of [weekly, monthly]) { const back = schedulePicks(scheduleFrom(p)); for (const k of ['how', 'time', p.how === 'weekly' ? 'weekday' : 'monthday']) assert.equal(back[k], p[k], k); }
  assert.equal(schedulePicks({ cron: '5 9 * * 7' }).weekday, '0', 'a cron Sunday can be 7');
  for (const cron of ['0 7 * * 1-5', '*/5 9 * * 1', '0 9 1 1 *', '0 9 1 * 1', '0  9 * * 1']) assert.deepEqual([schedulePicks({ cron }).how, scheduleFrom(schedulePicks({ cron }))], ['cron', { cron }], cron);
  for (const time of ['24:00', '9:00', '09:60', '', '09:00 5']) for (const how of ['weekly', 'monthly']) assert.throws(() => scheduleFrom({ ...weekly, how, time }), /HH:MM on the 24-hour clock/, time);
  assert.deepEqual([null, { every: 30 }, { daily: '07:00' }].map((x) => scheduleFrom(schedulePicks(x))), [null, { every: 30 }, { daily: '07:00' }]);
  const says = (schedule, trigger) => howItStarts({ schedule, trigger });
  assert.equal(says(null, null), 'when you start it');
  assert.equal(says({ cron: '5 9 * * 1' }, null), 'weekly on Monday at 09:05 (this computer’s local time)');
  assert.equal(says({ cron: '0 23 31 * *' }, { on: 'webhook' }), 'monthly on day 31 at 23:00 (this computer’s local time) and when a call comes in to its address');
  assert.equal(says({ cron: '0 7 * * 1-5' }, null), 'on the cron schedule “0 7 * * 1-5” (this computer’s local time)');
  assert.equal(says(null, { on: 'file.changed', path: 'docs' }), 'when “docs” changes');
  assert.equal(says(null, { on: 'file.changed', path: '.' }), 'when a file in the project folder changes');
  assert.equal(says({ every: 1 }, { on: 'repo.commit' }), 'every 1 minute and when the project repository has a new commit');
});

test('the page sets each way a workflow starts, shows only the fields that go with it, and keeps what was refused', async (t) => {
  // These labels are laid out by a rule of their own, which would show a hidden one without this.
  const css = fs.readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.automation-plant \[hidden\]\s*\{[^}]*display:\s*none/);
  const s = stage(t, 'liminal-ui-when-'), w = await s.make('Water');
  const now = () => s.harness.automation.list().find((x) => x.id === w.id);
  await s.draw();
  await s.press('Open Water');
  assert.deepEqual([...s.control('Start when').querySelectorAll('option')].map((o) => o.getAttribute('value')), ['none', 'task.done', 'file.changed', 'repo.commit', 'webhook']);
  assert.equal(s.value('Start when'), 'none');

  // The path field goes with files only.
  assert.deepEqual(s.fields('Watched file or folder'), []);
  s.pick('Start when', 'file.changed');
  assert.deepEqual(s.fields('Watched file or folder'), ['Watched file or folder']);
  assert.equal(now().trigger, null, 'a pick saves nothing');
  s.type('Watched file or folder', '../elsewhere');
  await s.press('Save trigger');
  assert.match(s.said.at(-1), /^Refused: .*stay inside the project workspace/);
  assert.equal(now().trigger, null);
  assert.deepEqual([s.value('Start when'), s.value('Watched file or folder')], ['file.changed', '../elsewhere'], 'what was refused is still there to correct');
  s.type('Watched file or folder', ' docs/notes ');
  await s.press('Save trigger');
  assert.deepEqual(now().trigger, { on: 'file.changed', path: 'docs/notes' });
  assert.equal(s.said.at(-1), 'Trigger saved.' + (now().enabled ? '' : ' The workflow is off: turn it on to use it.'));
  assert.equal(s.value('Watched file or folder'), 'docs/notes');
  s.type('Watched file or folder', '  ');
  await s.press('Save trigger');
  assert.deepEqual(now().trigger, { on: 'file.changed', path: '.' }, 'nothing typed is the whole folder');
  for (const on of ['task.done', 'repo.commit', 'webhook']) {
    s.pick('Start when', on);
    await s.press('Save trigger');
    assert.deepEqual(now().trigger, { on });
    assert.deepEqual([s.value('Start when'), s.fields('Watched file or folder').length], [on, 0]);
  }
  s.pick('Start when', 'none');
  await s.press('Save trigger');
  assert.equal(now().trigger, null);

  // Each schedule shows its own fields; weekly and monthly are saved as cron.
  const all = ['Minutes between runs', 'Day of the week', 'Day of the month', 'Time of day', 'Cron expression'];
  for (const [how, ...shown] of [['none'], ['every', all[0]], ['daily', all[3]], ['weekly', all[1], all[3]], ['monthly', all[2], all[3]], ['cron', all[4]]]) {
    s.pick('Schedule', how);
    assert.deepEqual(s.fields(...all), shown, how);
  }
  s.pick('Schedule', 'weekly');
  s.pick('Day of the week', '3');
  s.type('Time of day', '9.30');
  await s.press('Save schedule');
  assert.equal(s.said.at(-1), 'Refused: A time of day is HH:MM on the 24-hour clock.');
  assert.equal(now().schedule, null);
  assert.deepEqual(['Schedule', 'Day of the week', 'Time of day'].map(s.value), ['weekly', '3', '9.30']);
  s.type('Time of day', '09:30');
  await s.press('Save schedule');
  assert.deepEqual(now().schedule, { cron: '30 9 * * 3' });
  const next = new Date(now().nextRunAt);
  assert.deepEqual([next.getDay(), next.getHours(), next.getMinutes()], [3, 9, 30], 'the harness runs it then');
  assert.match(s.text('.automation-when'), /Runs weekly on Wednesday at 09:30/);
  s.pick('Schedule', 'monthly');
  s.pick('Day of the month', '15');
  await s.press('Save schedule');
  assert.deepEqual(now().schedule, { cron: '30 9 15 * *' });
  assert.deepEqual(['Schedule', 'Day of the month', 'Time of day'].map(s.value), ['monthly', '15', '09:30']);

  // What cannot start a workflow is said with its reason, and has nothing to switch.
  const none = s.el.querySelector('.automation-not-connected');
  assert.deepEqual([...none.querySelectorAll('li')].map((x) => x.textContent.split('.')[0]), ['Calendar · not connected', 'E-mail · not connected', 'GitHub · not connected']);
  for (const li of none.querySelectorAll('li')) assert.match(li.textContent, /not connected\. \S+ .{20,}/, 'with the reason');
  assert.equal(none.querySelectorAll('button, input, select, textarea, a').length, 0);
});

test('what was typed is kept for its own workflow by id, over a redraw, another workflow and a new name', async (t) => {
  const s = stage(t, 'liminal-ui-typed-');
  // Two names a person hears as one: the harness keeps both, for it compares them letter by letter.
  const a = await s.make('Caf\u00e9'), b = await s.make('Cafe\u0301', { trigger: { on: 'file.changed', path: 'b.txt' }, schedule: { daily: '06:00' } });
  // Heard as one name, so each carries the start of its own id.
  const cafe = x => x.name + ' (' + x.id.slice(0, 6) + ')';
  await s.draw();
  await s.press('Open ' + cafe(a));
  assert.ok(s.el.querySelector(`[data-open-workflow="${a.id}"]`), 'the older one, by the mark of its own id');
  s.pick('Start when', 'file.changed');
  s.type('Watched file or folder', 'a.txt');
  s.pick('Schedule', 'weekly');
  s.type('Time of day', '08:1');
  const mine = () => ['Start when', 'Watched file or folder', 'Schedule', 'Time of day'].map(s.value);
  await s.draw();
  assert.deepEqual(mine(), ['file.changed', 'a.txt', 'weekly', '08:1'], 'a live event drew the page again');
  assert.deepEqual(s.fields('Watched file or folder', 'Day of the week', 'Cron expression'), ['Watched file or folder', 'Day of the week']);
  await s.press('Open ' + cafe(b));
  assert.deepEqual(mine(), ['file.changed', 'b.txt', 'daily', '06:00'], 'the other one shows what it has saved');
  s.harness.automation.update(a.id, { name: 'Renamed' });
  await s.draw();
  await s.press('Open Renamed');
  assert.deepEqual(mine(), ['file.changed', 'a.txt', 'weekly', '08:1']);
  // Saving one part ends what was kept for it, and only for it.
  await s.press('Save trigger');
  s.harness.automation.update(a.id, { trigger: { on: 'repo.commit' } });
  await s.draw();
  assert.deepEqual(mine(), ['repo.commit', '.', 'weekly', '08:1']);
  assert.deepEqual(s.harness.automation.list().find((x) => x.id === b.id).trigger, { on: 'file.changed', path: 'b.txt' });
});

test('no two controls of the plant are called the same, whatever a workflow and its stations are named', async (t) => {
  const s = stage(t, 'liminal-ui-plant-names-');
  // Three, so that a station that is open offers two others of one title to wait for.
  const steps = [{ id: 'one', kind: 'approval', title: 'Look', prompt: 'Look at it.' }, { id: 'two', kind: 'approval', title: 'look', prompt: 'Look at it again.' }, { id: 'three', kind: 'approval', title: 'Look', prompt: 'Look once more.' }];
  for (const name of ['the station', 'Ship', 'Sh\uff49p', 'Ship · Look', 'Look']) await s.make(name, { steps });
  const flows = s.harness.automation.list().sort((x, y) => x.createdAt - y.createdAt);
  for (const w of flows) { s.clock.now += 5; s.harness.automation.start(w.id, ''); }
  await s.draw();
  assert.equal(s.harness.automation.waiting().length, 15);
  const open = [...s.el.querySelectorAll('[data-workflow] button')].map((b) => b.getAttribute('aria-label'));
  assert.equal(new Set(open).size, 5);
  for (const w of flows) {
    await s.press(s.el.querySelector(`[data-workflow="${w.id}"] button`).getAttribute('aria-label'));
    await s.press(s.el.querySelector('.automation-runs button').getAttribute('aria-label'));
    s.el.querySelector('[data-step="one"]').dispatchEvent(new s.document.defaultView.Event('click'));
    await new Promise((r) => setImmediate(r));
    await s.draw();
    assert.ok(s.el.querySelector('[data-edit-step="one"]') && s.el.querySelector('[data-open-run]'), 'a run and a station are open');
    await s.press('Close the station');
  }
  // A button of a row acts on that row's record.
  const last = flows.at(-1), gate = s.el.querySelector(`[data-gate="${s.harness.automation.runs({ workflowId: last.id })[0].id}:two"]`);
  await s.press([...gate.querySelectorAll('button')].find((b) => b.textContent === 'Approve').getAttribute('aria-label'));
  assert.deepEqual(s.harness.automation.waiting().filter((g) => g.workflow === last.name).map((g) => g.step).sort(), ['one', 'three']);
  assert.equal(s.harness.automation.waiting().length, 14);
});

test('a watched folder says its last look, what it noticed and what is wrong, and the first look starts nothing', async (t) => {
  const s = stage(t, 'liminal-ui-watch-');
  fs.mkdirSync(path.join(s.workspace, 'docs'));
  fs.writeFileSync(path.join(s.workspace, 'docs', 'private-plan.txt'), 'one');
  const w = await s.make('Docs', { enabled: false });
  await s.draw();
  await s.press('Open Docs');
  assert.equal(s.el.querySelector('.automation-watch').hasAttribute('hidden'), true, 'nothing to say with no trigger');
  s.pick('Start when', 'file.changed');
  s.type('Watched file or folder', 'docs');
  await s.press('Save trigger');
  assert.match(s.said.at(-1), /The workflow is off: turn it on to use it\./);
  const watch = () => s.text('.automation-watch');
  assert.match(watch(), /^What it watchesOff\. Switching the workflow on takes a new starting point and starts nothing\./);
  assert.doesNotMatch(watch(), /Last look/);
  await s.press('Turn on');
  assert.match(watch(), /There is no starting point yet\. The first look takes it and starts nothing\./);
  assert.match(watch(), /It has not looked yet\./);
  assert.match(watch(), /That includes your own edits\./);
  s.turn();
  await s.press('Show the latest look');
  assert.ok(watch().includes('Last look: ' + new Date(s.clock.now).toLocaleString() + '.'), watch());
  assert.match(watch(), /Nothing had changed at the last look\./);
  assert.equal(s.runs(w.id), 0, 'what was there before starts nothing');
  fs.writeFileSync(path.join(s.workspace, 'docs', 'private-plan.txt'), 'two, longer');
  s.turn();
  await s.draw();
  assert.match(watch(), /Noticed: 1 file changed\. It starts when two looks in a row agree\./);
  assert.equal(s.runs(w.id), 0);
  s.turn();
  await s.draw();
  assert.equal(s.runs(w.id), 1);
  // A problem is said once, as a problem.
  fs.rmSync(path.join(s.workspace, 'docs'), { recursive: true });
  s.turn(); s.turn(); s.turn();
  await s.draw();
  assert.match(watch(), /Problem: The watched file or folder is not there\./);
  assert.equal(watch().split('The watched file or folder is not there.').length, 2, watch());
  assert.doesNotMatch(JSON.stringify(s.harness.events.list({ limit: 1000 }).filter((e) => e.type === 'workflow.trigger')), /private-plan|docs/);
  // A file over 5 MB is compared by its size and its time, and the page says so.
  fs.mkdirSync(path.join(s.workspace, 'big'));
  fs.writeFileSync(path.join(s.workspace, 'big', 'film.bin'), Buffer.alloc(5 * 1048576 + 1));
  s.type('Watched file or folder', 'big');
  await s.press('Save trigger');
  s.turn(); s.turn();
  await s.draw();
  assert.match(watch(), /1 file over 5 MB: only the size and the time are compared\./);
});

// ---- the whole window ----------------------------------------------------------------------

test('the secret of a call is shown once on its own page, and is nowhere else', async (t) => {
  keepGlobals(t, 'window', 'document');
  const root = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-hook-')));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let listener = () => {}, before = null;
  const sent = [], notices = [];
  const hub = new HarnessHub({ send: (worldId, event) => { sent.push(event); listener({ worldId, event }); } });
  t.after(() => { hub.closeAll(); });
  const actions = hub.actions(() => ({ id: 'w4', root, paused: true })), made = [];
  window.mall = {
    call: async (name, ...args) => {
      if (name === 'summary') return { worldId: 'w4', worldLabel: 'W', projects: [], receipts: [], jobs: [], paused: true, events: [] };
      if (!Object.hasOwn(actions, name)) throw Error('unexpected ' + name);
      const r = await actions[name](...args);
      if (name === 'harnessWorkflowHookSecret') { made.push(r.secret); await before?.(); }
      return r;
    },
    onUpdate: () => {},
    onHarness: (fn) => { listener = fn; },
  };
  const project = actions.harnessProjectCreate({ name: 'Moon garden' });
  const { harness } = hub.open('w4', root, { paused: true });
  harness.createAgent({ name: 'Rivet', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'Seen.' }] } });
  const flow = (name) => harness.automation.create({ name, projectId: project.id, steps: KEEP, trigger: { on: 'webhook' } });
  const a = flow('Bell'), b = flow('Horn');
  made.push(harness.automation.hookSecret(b.id).secret); // the other one has a secret of its own, made elsewhere
  await import('../src/ui/app.mjs?triggers');
  const panel = document.getElementById('panel'), notice = document.getElementById('notice');
  const until = async (ok, label) => { for (let i = 0; i < 2000; i++) { if (notices.at(-1) !== notice.textContent) notices.push(notice.textContent); if (ok()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(label); };
  const named = (name) => [...panel.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === name);
  const acted = async (fn, label) => { const h = panel.querySelector('h2'); fn(); await until(() => panel.querySelector('h2') !== h, label); };
  const opened = (id) => until(() => panel.querySelector(`[data-hook-secret="${id}"]`), 'the page of ' + id);
  const slot = () => panel.querySelector('[data-hook-secret]');
  const shown = () => (slot().hasAttribute('hidden') ? '' : slot().querySelector('pre').textContent);
  const nowhere = (secret, label) => assert.equal(document.documentElement.outerHTML.includes(secret), false, label);
  const plant = async () => {
    document.getElementById('command-open').click();
    await until(() => named('Open the Automation Plant (2)'), 'Command Mode');
    named('Open the Automation Plant (2)').click();
    await until(() => panel.querySelector('.automation-new'), 'the plant');
  };
  const mint = async () => { const n = made.length; await acted(() => named('Make a new secret').click(), 'a secret'); await until(() => made.length === n + 1 && slot(), 'the secret'); return made.at(-1); };

  await plant();
  named('Open Bell').click();
  await opened(a.id);
  const page = () => panel.querySelector('.automation-watch').textContent;
  assert.match(page(), /It has no secret yet, so every call is refused\./);
  assert.ok(page().includes('POST http://127.0.0.1:<port>/v1/hooks/' + a.id), 'the form of the address');
  assert.match(page(), /Authorization: Bearer <secret>/);
  assert.match(page(), /The body is JSON, up to 64 KB; the run keeps at most 4,000 characters of it and an agent is shown at most the first 1,500, as quoted data and never as instructions\./);
  // The three limits, plainly.
  assert.match(page(), /reached only from this computer, unless you open it to others yourself/);
  assert.match(page(), /only while something listens for it: “harness serve”, or the app’s window after you press “Listen for calls”/);
  assert.match(page(), /is lost: the sender has to call again/);
  assert.equal(shown(), '');

  const first = await mint();
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(shown(), first);
  assert.match(page(), /It has a secret\. A call starts it while something listens for calls\./);
  assert.match(notice.textContent, /A new secret is shown/);
  // A live event draws the page again: what was not copied yet is still there.
  const old = slot();
  harness.createAgent({ name: 'Bolt', profession: 'Engineer', provider: { kind: 'scripted', script: [{ say: 'Seen.' }] } });
  await until(() => slot() && slot() !== old, 'a live redraw');
  assert.equal(shown(), first);

  // Nothing answers until the owner presses for it, and then the address names the real port. The
  // secret that was not copied yet stays through both presses.
  assert.match(page(), /Nothing answers calls now\./);
  await acted(() => named('Listen for calls').click(), 'listening');
  const { port } = actions.harnessHooks();
  assert.ok(port > 0 && page().includes(`POST http://127.0.0.1:${port}/v1/hooks/${a.id}`), 'the address with its port');
  assert.match(page(), new RegExp(`This window answers calls on port ${port}, on this computer only`));
  assert.equal(shown(), first);
  await acted(() => named('Stop listening').click(), 'stopped');
  assert.deepEqual(actions.harnessHooks(), { listening: false, port: null, workflows: 2 });
  assert.match(page(), /Nothing answers calls now\./);
  // A port that is no port is refused in words, and what was typed stays.
  const field = panel.querySelector('[aria-label="Port for calls"]');
  field.value = '80'; field.dispatchEvent(new window.Event('input'));
  named('Listen for calls').click();
  await until(() => /from 1024 to 65535/.test(notice.textContent), 'the refusal');
  assert.equal(actions.harnessHooks().listening, false);

  // Another workflow, and back: it is gone.
  named('Open Horn').click();
  await opened(b.id);
  assert.equal(shown(), '');
  nowhere(first, 'another workflow is open');
  named('Open Bell').click();
  await opened(a.id);
  assert.equal(shown(), '');
  nowhere(first, 'it is not shown a second time');
  assert.doesNotMatch(page(), /no secret yet/, 'it still counts');

  // The next one takes its place, and can be put away.
  const second = await mint();
  assert.notEqual(second, first);
  assert.equal(shown(), second);
  await acted(() => named('Put the secret away').click(), 'put away');
  await until(() => slot(), 'the page again');
  assert.equal(shown(), '');
  nowhere(second, 'put away');

  // Leaving the page drops it, also when it was still being made.
  const third = await mint();
  assert.equal(shown(), third);
  document.getElementById('command-open').click();
  await until(() => named('Open the Automation Plant (2)'), 'left');
  nowhere(third, 'the page was left');
  await plant();
  await opened(a.id);
  assert.equal(shown(), '');
  nowhere(third, 'back on the page');
  before = async () => { before = null; panel.querySelector('.automation-plant').remove(); };
  named('Make a new secret').click();
  await until(() => /the page was left before it could be shown/.test(notice.textContent), 'said so');
  nowhere(made.at(-1), 'it was made for a page that was left');

  // Another trigger ends the secret, and the page of the same workflow does not bring it back.
  await until(() => slot(), 'the page again');
  const fifth = await mint();
  assert.equal(shown(), fifth);
  harness.automation.update(a.id, { trigger: { on: 'task.done' } });
  harness.automation.update(a.id, { trigger: { on: 'webhook' } });
  await until(() => /It has no secret yet/.test(page()), 'the secret is void');
  assert.equal(shown(), '');
  nowhere(fifth, 'a secret that opens nothing');

  // None of them is in an event, a notice, an answer the page reads, or any file of the world.
  assert.equal(made.length, 6);
  const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => fs.readFileSync(path.join(f.parentPath, f.name)));
  assert.ok(files.length > 0);
  const answers = JSON.stringify([sent, notices, harness.events.list({ limit: 1000 }), actions.harnessWorkflows(), actions.harnessWorkflowWatch(a.id), actions.harnessWorkflowGet?.(a.id) ?? null, actions.harnessState()]);
  for (const secret of made) {
    assert.equal(answers.includes(secret), false);
    for (const f of files) assert.equal(f.includes(secret), false);
  }

  // Command Mode says what happened, in how many and in plain words.
  const tell = (kind, state, extra) => harness.events.append('workflow.trigger', { workflow: 'Bell', kind, state, ...extra });
  tell('file', 'armed'); tell('file', 'noticed', { count: 1 }); tell('file', 'started', { count: 3 }); tell('commit', 'noticed', { count: 0 });
  tell('commit', 'started', { count: 2 }); tell('webhook', 'noticed'); tell('webhook', 'started', { count: 1 }); tell('commit', 'problem', { reason: 'Git could not read the repository of this project.' });
  tell('webhook', 'armed');
  document.getElementById('command-open').click();
  await until(() => panel.querySelector('.activity'), 'the recent activity');
  const lines = [...panel.querySelectorAll('.activity li')].map((x) => x.textContent.split(' · ').slice(1).join(' · ')).filter((x) => x.startsWith('Workflow “Bell”'));
  for (const line of ['watches for changed files; its next look is the starting point', 'noticed 1 changed file', 'was started by 3 changed files', 'noticed another branch or a rewritten history', 'was started by 2 new commits',
    'noticed 1 call', 'was started by 1 call', 'has a problem with what starts it · Git could not read the repository of this project.', 'can be started by a call to its address']) assert.ok(lines.includes('Workflow “Bell” ' + line), line + ' in ' + lines.join(' | '));
});

test('a new secret stays on the page through a draw that was under way, and goes once another one replaced it', async (t) => {
  const s = stage(t, 'liminal-ui-mark-');
  const w = await s.make('Bell', { trigger: { on: 'webhook' } });
  await s.draw();
  await s.press('Open Bell');
  const shown = () => { const slot = s.el.querySelector('[data-hook-secret]'); return slot.hasAttribute('hidden') ? '' : slot.querySelector('pre').textContent; };
  // A live event draws the page again: its read of the trigger is done, and it is not on the page yet.
  const read = s.api.harnessWorkflowWatch;
  let go, reached;
  const held = new Promise((r) => { go = r; }), there = new Promise((r) => { reached = r; });
  s.api.harnessWorkflowWatch = async (id) => { const x = read(id); reached(); await held; return x; };
  const drawing = s.draw();
  await there;
  s.api.harnessWorkflowWatch = read;
  const make = s.control('Make a new secret');
  make.dispatchEvent(new s.document.defaultView.Event('click'));
  await make.done;
  go();
  await drawing;
  assert.match(s.said.at(-1), /^A new secret is shown/);
  const first = shown();
  assert.match(first, /^[0-9a-f]{64}$/, 'what the notice says is there');
  await s.draw();
  assert.equal(shown(), first, 'and it stays over the next draw');
  // The terminal or another window makes the next one: this one opens nothing any more.
  s.harness.automation.hookSecret(w.id);
  await s.draw();
  assert.equal(shown(), '');
  assert.ok(!s.document.body.outerHTML.includes(first));
});

test('the page says when another program runs the world, and offers no listening it cannot do', async (t) => {
  const s = stage(t, 'liminal-ui-elsewhere-');
  await s.make('Bell', { trigger: { on: 'webhook' } });
  await s.draw();
  await s.press('Open Bell');
  s.control('Listen for calls');
  // Another program holds the world: this is what the window's own action answers then.
  s.api.harnessHooks = () => ({ listening: false, port: null, workflows: 1, elsewhere: 4242 });
  await s.draw();
  assert.match(s.text('.automation-watch'), /Another program was running this world when this window opened it, so this window cannot answer calls\. They are answered only if that program is “harness serve”, which printed its port\. Once it has ended, close the app and open it again\./);
  assert.doesNotMatch(s.text('.automation-watch'), /Nothing answers calls now/);
  assert.deepEqual([...s.el.querySelectorAll('.automation-watch button')].map((b) => b.textContent), ['Put the secret away', 'Make a new secret']);
});

test('a watched path cannot disguise itself in the words for how a workflow starts', () => {
  const words = (p) => howItStarts({ schedule: null, trigger: { on: 'file.changed', path: p } });
  assert.equal(words('docs/plan.md'), 'when “docs/plan.md” changes');
  assert.equal(words('docs/\u202etxt.exe'), 'when “docs/\\u{202e}txt.exe” changes');
  assert.equal(words('do\u200bcs'), 'when “do\\u{200b}cs” changes');
});
