import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { HarnessHub } from '../src/harness/desktop.js';
import { commsPanel } from '../src/ui/comms-panel.mjs';
import { approvalsPanel } from '../src/ui/approvals-panel.mjs';
import { fill, readingIn, showsOnce, typingIn } from '../src/ui/mount.mjs';

const require = createRequire(import.meta.url);
const { removeLater } = require('./tempdir.js');
const { Harness } = require('../src/harness');
const mcpServer = require('../src/harness/mcp-server.js');
const { CAPABILITIES } = require('../src/harness/comms.js');
const { shown: plainText } = require('../src/harness/proposals.js');

const heard = s => String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const pause = (ms = 3) => new Promise(r => setTimeout(r, ms)); // records made in order, never in one millisecond
const DAY = 86400000, SECRET = /lmcp_[\w-]{20,}/;
const MOVED = 'This is not what you were shown any more, so nothing was decided. Read it again as it is now.';
const MAIN = fs.readFileSync(new URL('../src/desktop/main.js', import.meta.url), 'utf8');

// Giving access starts from the system's own dialog, which lives in the main process. Its own text is
// read from there and run over a real harness, with a stand-in for the dialog only.
function native(harness, { root = '' } = {}) {
  const from = MAIN.indexOf('  harnessMcpGrant:'), source = MAIN.slice(from + '  harnessMcpGrant:'.length, MAIN.indexOf('\n  },\n', from) + 4);
  assert.ok(from > 0 && source.startsWith('async(input)=>{'));
  const d = { asked: [], worlds: { activeId: 'w' }, answer: 0, during() {} };
  const dialog = { showMessageBox: async (win, options) => { d.asked.push(options); await d.during(); return { response: d.answer }; } };
  d.grant = Function('worlds', 'hub', 'mall', 'dialog', 'win', 'mcpServer', 'plainText', 'return (' + source + ')')(
    d.worlds, { open: () => ({ harness }) }, () => ({ root, isPaused: () => true }), dialog, {}, mcpServer, plainText);
  return d;
}

// The screen drawn by its own module over a real harness in a paused world. Only the page helpers are
// the test's own. A draw takes the place of the one before it in the document, as in the app, and
// checks that no two controls on the page are heard the same.
function stage(t, prefix) {
  keepGlobals(t, 'document');
  const root = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  const hub = new HarnessHub();
  t.after(() => { hub.closeAll(); });
  const place = { id: 'w', root, paused: true }, api = hub.actions(() => place);
  const { harness, tail } = hub.open('w', root, { paused: true }), dialog = native(harness, { root });
  api.harnessMcpGrant = dialog.grant; // the main process adds this action to the ones of the hub
  const { document } = parseHTML('<!doctype html><html><body><main></main></body></html>');
  globalThis.document = document;
  const keys = { on: document.body }, page = { ran: [], copies: true };
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => keys.on?.isConnected ? keys.on : document.body });
  Object.assign(document.defaultView.HTMLElement.prototype, { focus() { keys.on = this; }, select() { page.selected = this; } });
  document.execCommand = what => { page.ran.push([what, page.selected?.value]); if (page.copies === 'throws') throw Error('no'); return page.copies; };
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
    return el;
  };
  const group = (...els) => { const d = node('div'); for (const e of els) assert.ok(e?.nodeType, 'a row or a box is handed elements only'); d.append(...els); return d; };
  const said = [], opened = [], called = [], holder = document.querySelector('main');
  let acting = null, panels = () => true;
  const ctx = { call: async (key, ...args) => { called.push([key, ...args]); if (args.length > 3 || !Object.hasOwn(api, key)) throw Error('Unknown operation.'); return api[key](...args); },
    act: fn => { acting = (async () => { try { await fn(); } catch (e) { said.push('Refused: ' + e.message); } })(); return acting; },
    say(m) { said.push(m); }, open(id) { opened.push(id); }, hasPanel: id => panels(id), node,
    button: (label, fn) => { const b = node('button', label); b.addEventListener('click', e => { const r = fn(e); if (r?.then) acting = r; }); return b; },
    row: group, box: group, text: s => node('p', s) };
  const event = name => new document.defaultView.Event(name);
  const look = el => {
    const names = [...el.querySelectorAll('button, summary')].map(b => b.textContent).concat([...el.querySelectorAll('[aria-label]')].map(x => x.getAttribute('aria-label')));
    const all = names.map(heard);
    assert.deepEqual(all.filter((n, i) => all.indexOf(n) !== i), [], 'no two controls on the screen are heard the same');
    for (const x of el.querySelectorAll('input:not([type=checkbox]), select, textarea, input')) assert.ok(x.getAttribute('aria-label'), 'every field has a name');
    const only = (found, name) => { assert.equal(found.length, 1, name); return found[0]; };
    return { el, names, text: el.textContent, lines: [...el.querySelectorAll('p')].map(p => p.textContent), items: [...el.querySelectorAll('li')].map(p => p.textContent), has: name => names.includes(name),
      button: name => only([...el.querySelectorAll('button')].filter(x => x.textContent === name), name),
      fold: name => only([...el.querySelectorAll('details')].filter(x => x.querySelector('summary').textContent === name), name),
      field: name => only([...el.querySelectorAll('[aria-label]')].filter(x => x.getAttribute('aria-label') === name), name),
      press: async name => { acting = null; only([...el.querySelectorAll('button')].filter(x => x.textContent === name), name).dispatchEvent(event('click')); await acting; await pause(); } };
  };
  const draw = async (panel = commsPanel) => { const el = await panel(ctx); holder.replaceChildren(el); await pause(5); return look(el); };
  const now = () => look(holder.firstElementChild);
  const type = (el, value) => { el.value = value; el.dispatchEvent(event('input')); };
  const tick = (el, on = true) => { el.checked = on; el.dispatchEvent(event('change')); };
  const pick = (el, words) => {
    const options = [...el.querySelectorAll('option')], want = options.filter(o => o.textContent === words);
    assert.equal(want.length, 1, words);
    for (const o of options) o.removeAttribute('selected');
    want[0].setAttribute('selected', ''); el.dispatchEvent(event('change'));
  };
  const picked = el => [...el.querySelectorAll('option')].find(o => o.selected).textContent;
  const toggle = (el, open) => { el.open = open; el.dispatchEvent(event('toggle')); };
  const project = (name = 'Atlas') => harness.createProject({ name });
  const access = (input = {}) => harness.comms.create({ name: 'Helper', capabilities: ['projects.read', 'propose'], allProjects: true, ...input });
  const suggest = (id, tool, args) => /Proposal: (\S+)/.exec(harness.comms.call(id, tool, { project_id: harness.projects()[0].id, ...args }).text)[1];
  const worker = () => harness.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ say: 'ok' }] } });
  return { hub, api, harness, tail, dialog, place, root, document, keys, page, ctx, holder, said, opened, called, draw, now, type, tick, pick, picked, toggle, project, access, suggest, worker, panels: fn => { panels = fn; } };
}

test('no two controls of the Communications Center are called the same, whatever an access or a project is named', async t => {
  const s = stage(t, 'liminal-ui-comms-names-');
  const names = ['Helper', 'helper', 'Helper for good', 'Caf\u00e9', 'Cafe\u0301', 'What Helper may do', 'Earlier calls', 'Hel\u200bper'];
  const made = [];
  for (const name of names) { made.push(s.access({ name }).grant.id); await pause(); }
  for (const name of ['Atlas', 'ATLAS', 'Choose what it covers', 'All projects, also those made later']) { s.project(name); await pause(); }
  const p = await s.draw();
  // Newest first. One that sounds like another access, or like a control of the page itself, carries
  // the start of its own id; the one that sounds like nothing else keeps its plain name.
  const marked = i => names[i] + ' (' + made[i].slice(0, 6) + ')';
  assert.deepEqual(p.names.filter(n => n.startsWith('Revoke ')), ['Hel?per', marked(6), marked(5), marked(4), marked(3), marked(2), marked(1), marked(0)].map(n => 'Revoke ' + n));
  assert.ok(p.lines.includes('An access limits a program that keeps to it. A program that runs as you can open this world’s files by itself, with or without an access.'));
  const scopes = [...p.field('What the new access covers').querySelectorAll('option')].map(o => heard(o.textContent));
  assert.equal(new Set(scopes).size, scopes.length, 'no two choices read the same');
  // One after another waits for its second press; the draw itself checks the names each time.
  for (const n of p.names.filter(x => x.startsWith('Revoke '))) {
    await (await s.draw()).press(n);
    const q = await s.draw();
    assert.ok(q.has(n + ' for good') && !q.has(n), n);
    await q.press('Keep ' + n.slice(7));
  }
  assert.equal(s.harness.comms.grants().filter(g => g.live).length, names.length, 'nothing was revoked');
});

test('nothing is chosen for the owner in the form, a wrong form is refused before any question, and what is typed stays', async t => {
  const s = stage(t, 'liminal-ui-comms-form-'), atlas = s.project(); s.project('Harbour');
  let p = await s.draw();
  assert.deepEqual([p.field('Name of the new access').value, s.picked(p.field('What the new access covers')), s.picked(p.field('When the new access ends'))], ['', 'Choose what it covers', 'After 30 days']);
  assert.equal(p.el.querySelectorAll('input[type=checkbox]').length, CAPABILITIES.length);
  for (const c of CAPABILITIES) {
    const box = p.field(c.label);
    assert.equal(box.checked, false, c.label);
    assert.equal(p.el.querySelector('[id="' + box.getAttribute('aria-describedby') + '"]').textContent.trim(), c.words, 'a box says what it opens');
  }
  const refused = async (words) => { await p.press('Give access…'); assert.match(s.said.at(-1), words); assert.equal(s.dialog.asked.length, 0); };
  await refused(/^Give the access a name of 1 to 60 characters\.$/);
  s.type(p.field('Name of the new access'), 'Helper');
  await refused(/^Choose what the access may do, from: /);
  s.tick(p.field('Tasks'));
  await refused(/^Choose one project, or say that the access covers all projects\.$/);
  // Drawn again by a live event: all of it is still there, by the record's id and not by its name.
  s.pick(p.field('What the new access covers'), 'Atlas'); s.pick(p.field('When the new access ends'), 'After 90 days');
  p = await s.draw();
  assert.deepEqual([p.field('Name of the new access').value, p.field('Tasks').checked, p.field('Agents').checked, s.picked(p.field('What the new access covers')), s.picked(p.field('When the new access ends'))], ['Helper', true, false, 'Atlas', 'After 90 days']);
  s.dialog.answer = 1;
  await p.press('Give access…');
  assert.deepEqual(s.called.filter(c => c[0] === 'harnessMcpGrant').at(-1), ['harnessMcpGrant', { name: 'Helper', capabilities: ['tasks.read'], projectId: atlas.id, days: 90 }]);
  assert.deepEqual([s.said.at(-1), s.harness.comms.grants()], ['No access was given.', []]);
  p = await s.draw();
  assert.equal(p.field('Name of the new access').value, 'Helper', 'saying no in the dialog keeps the form');
  s.pick(p.field('What the new access covers'), 'All projects, also those made later'); s.pick(p.field('When the new access ends'), 'Only when you revoke it');
  await p.press('Give access…');
  assert.deepEqual(s.called.filter(c => c[0] === 'harnessMcpGrant').at(-1)[1], { name: 'Helper', capabilities: ['tasks.read'], allProjects: true });
  // Another world starts clean: nothing typed in one is offered in the other.
  const second = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-comms-second-')));
  t.after(() => { s.hub.close('v'); });
  Object.assign(s.place, { id: 'v', root: second });
  p = await s.draw();
  assert.deepEqual([p.field('Name of the new access').value, p.field('Tasks').checked, s.picked(p.field('What the new access covers'))], ['', false, 'Choose what it covers']);
});

test('the secret is on the page once: it is gone with the next draw, and it is in no answer, event, message or file', async t => {
  const s = stage(t, 'liminal-ui-comms-secret-');
  s.project();
  let p = await s.draw();
  s.type(p.field('Name of the new access'), 'Helper'); s.tick(p.field('Tasks')); s.pick(p.field('What the new access covers'), 'Atlas');
  // A live event draws the page again while the question is on the screen: the secret lands on the page that is there now.
  s.dialog.during = async () => { await s.draw(); };
  await p.press('Give access…');
  assert.equal(s.dialog.asked.length, 1);
  p = s.now();
  const secret = p.field('The secret').value, settings = p.field('The text for the client’s settings').value;
  assert.match(secret, SECRET);
  assert.ok(s.harness.comms.authenticate(secret), 'it is the one that opens the access');
  assert.deepEqual(JSON.parse(settings), { mcpServers: { 'liminal-os': mcpServer.settings(s.harness.folder, secret) } });
  assert.ok(p.el.querySelector('[data-once]').contains(p.field('The secret')), 'the window knows that this is shown once');
  for (const name of ['The secret', 'The text for the client’s settings']) assert.deepEqual([p.field(name).hasAttribute('readonly'), p.field(name).getAttribute('autocomplete')], [true, 'off'], name);
  assert.ok(p.has('Revoke Helper'), 'and the page around it is the one with the new access');
  assert.equal(s.keys.on.textContent, 'The secret of “Helper”', 'the keyboard is taken to it');
  assert.equal(p.field('Name of the new access').value, '', 'the form is empty again');
  assert.ok(p.lines.includes('Copy it now. Another button on this page takes this box away, and then nobody can see the secret again, not even this app. Until then the page shows nothing new.'));
  // The next draw has nothing to show, for nothing kept it.
  p = await s.draw();
  assert.ok(!p.el.querySelector('[data-once]'));
  const nowhere = [p.el.outerHTML, JSON.stringify([s.said, await s.api.harnessComms(), await s.api.harnessConnections(), s.api.harnessApprovalOffice(), s.harness.events.list(), s.dialog.asked])];
  for (const f of fs.readdirSync(s.harness.folder, { recursive: true, withFileTypes: true })) if (f.isFile()) nowhere.push(fs.readFileSync(path.join(f.parentPath ?? f.path, f.name), 'latin1'));
  for (const where of nowhere) { assert.equal(where.includes(secret), false); assert.equal(where.includes(secret.slice(5)), false); }
  const digest = require('node:crypto').createHash('sha256').update(secret).digest('hex');
  assert.equal(nowhere.slice(0, 2).some(x => x.includes(digest)), false, 'nor its hash, on the page or in an answer to it');
  // What came back with it is put into those two fields and into nothing the page keeps between draws.
  const source = fs.readFileSync(new URL('../src/ui/comms-panel.mjs', import.meta.url), 'utf8');
  assert.deepEqual(source.match(/made\.(?:secret|settings)\b/g), ['made.secret', 'made.settings']);
  assert.equal(/\bui\.[^;]*\bmade\b/.test(source), false);
});

test('the secret and the settings text are copied, and when they cannot be, the page says what to press', async t => {
  const s = stage(t, 'liminal-ui-comms-copy-');
  let p = await s.draw();
  s.type(p.field('Name of the new access'), 'Helper'); s.tick(p.field('Proposals')); s.pick(p.field('What the new access covers'), 'All projects, also those made later');
  await p.press('Give access…');
  p = s.now();
  const secret = p.field('The secret').value, settings = p.field('The text for the client’s settings').value;
  await p.press('Copy the secret');
  assert.deepEqual(s.page.ran, [['copy', secret]]);
  assert.equal(s.said.at(-1), 'The secret is on the clipboard, where other programs can read it. Copy something else when you are done.');
  await p.press('Copy the text for the settings');
  assert.deepEqual(s.page.ran.at(-1), ['copy', settings]);
  for (const copies of [false, 'throws']) {
    s.page.copies = copies;
    await p.press('Copy the secret');
    assert.equal(s.said.at(-1), 'It could not be copied. It is selected: press Ctrl+C, or Command+C on a Mac.');
    assert.equal(s.page.selected.value, secret);
  }
  assert.equal(s.now().field('The secret').value, secret, 'copying leaves it where it is');
  await p.press('Put the secret away');
  assert.equal(s.said.at(-1), 'The secret is put away.');
  assert.ok(!(await s.draw()).el.querySelector('[data-once]'));
  assert.equal(JSON.stringify(s.said).includes(secret), false);
});

test('an access given while the page was closed says that its secret was not shown', async t => {
  const s = stage(t, 'liminal-ui-comms-closed-');
  const p = await s.draw();
  s.type(p.field('Name of the new access'), 'Helper'); s.tick(p.field('Proposals')); s.pick(p.field('What the new access covers'), 'All projects, also those made later');
  s.dialog.during = () => { s.holder.remove(); };
  await p.press('Give access…');
  assert.equal(s.said.at(-1), 'The access “Helper” was given, but this page was closed before its secret could be shown. Revoke it and give a new one.');
  assert.equal(p.button('Give access…').hasAttribute('disabled') || p.button('Give access…').disabled, false);
});

test('an access is revoked with a second press, and one that you revoked reads unlike one that ended', async t => {
  const s = stage(t, 'liminal-ui-comms-revoke-'), atlas = s.project();
  s.worker();
  const a = s.access({ name: 'Desk', projectId: atlas.id, allProjects: undefined }); await pause();
  const b = s.access({ name: 'Short', days: 1 }); await pause();
  s.access({ name: 'Long' });
  s.harness.comms.call(a.grant.id, 'list_projects', {});
  let p = await s.draw();
  assert.ok(p.lines.includes('It covers the project “Atlas”.') && p.lines.includes('It covers all projects, also those made later.'));
  assert.ok(p.lines.some(l => /^Last tried .+ · no end until you revoke it · given /.test(l)) && p.lines.some(l => /^Not tried yet · ends .+ · given /.test(l)));
  assert.ok(p.items.includes('Projects: The names of the projects this access covers.'));
  const id = s.suggest(a.grant.id, 'propose_task', { title: 'Tide note', goal: 'Write down the tide.' });
  // The box that is open and the access that waits for a second press stay with their own record, through every draw.
  s.toggle(p.fold('What Desk may do'), true);
  await p.press('Revoke Desk');
  p = await s.draw();
  assert.deepEqual([p.fold('What Desk may do').open, p.fold('What Long may do').open], [true, false]);
  assert.ok(p.has('Revoke Desk for good') && p.has('Revoke Long'));
  assert.equal(s.harness.comms.grants().find(g => g.id === a.grant.id).live, true, 'one press revokes nothing');
  await p.press('Revoke Desk for good');
  assert.equal(s.said.at(-1), 'Revoked. Its next call is refused.');
  assert.throws(() => s.harness.comms.call(a.grant.id, 'list_projects', {}), /This access does not open that\./);
  s.harness.now = () => Date.now() + 2 * DAY;
  p = await s.draw();
  assert.deepEqual(p.names.filter(n => n.startsWith('Revoke ')), ['Revoke Long']);
  const over = [...p.fold('Accesses that are over (2)').querySelectorAll('li')].map(x => x.textContent);
  assert.ok(over.some(x => /^Desk · you revoked it .+ · last tried /.test(x)) && over.some(x => /^Short · it ended by itself .+ · never tried$/.test(x)), over.join('\n'));
  // A refused try is kept as the last try, and is not called a use: the access had ended by then.
  assert.throws(() => s.harness.comms.call(b.grant.id, 'list_projects', {}), /This access does not open that\./);
  p = await s.draw();
  const tried = [...p.fold('Accesses that are over (2)').querySelectorAll('li')].map(x => x.textContent);
  assert.ok(tried.some(x => /^Short · it ended by itself .+ · last tried /.test(x)), tried.join('\n'));
  assert.equal(p.lines.concat(tried).some(x => /last used|used yet|never used/i.test(x)), false);
  assert.ok(b.grant.id && [...p.fold('Proposals that are over (1)').querySelectorAll('li')][0].textContent.includes('Desk'));
  assert.equal(s.harness.comms.requests({ status: 'decided' })[0].id, id);
});

for (const [where, panel] of [['Communications Center', commsPanel], ['Approval Office', approvalsPanel]]) test(`a press in the ${where} decides exactly the suggestion that was shown`, async t => {
  const s = stage(t, 'liminal-ui-comms-decide-'), atlas = s.project(), { grant: { id } } = s.access({ projectId: atlas.id, allProjects: undefined });
  s.worker();
  const file = s.suggest(id, 'propose_file', { path: 'notes.txt', content: 'The tide\u202e is in.' }); await pause();
  const task = s.suggest(id, 'propose_task', { title: 'Tide note', goal: 'Write down the tide.' });
  const button = (page, word, which) => page.names.find(n => n.startsWith(word) && n.endsWith('(' + which.slice(0, 8) + ')'));
  let p = await s.draw(panel);
  assert.ok(p.text.includes('This is text written by an outside client, a program you let in. Nothing has been changed.'));
  assert.ok([...p.el.querySelectorAll('pre')].some(x => x.textContent === 'The tide\\u{202e} is in.'), 'what does not show is printed as a code');
  assert.match(p.text, /1 character in it does not show, or shows as something else\. It is printed here as \\u\{…\} codes, and would be kept as sent\./);
  // Between the drawing and the press the file appears: the press would now replace something, so nothing is decided.
  fs.writeFileSync(path.join(atlas.workspace, 'notes.txt'), 'Mine.');
  for (const word of ['Approve ', 'Deny ']) {
    await p.press(button(p, word, file));
    assert.equal(s.said.at(-1), 'Refused: ' + MOVED);
  }
  assert.deepEqual([fs.readFileSync(path.join(atlas.workspace, 'notes.txt'), 'utf8'), s.harness.comms.requests().length], ['Mine.', 2]);
  p = await s.draw(panel);
  await p.press(button(p, 'Deny ', file));
  assert.equal(s.harness.comms.requests({ status: 'decided' })[0].status, 'denied');
  p = await s.draw(panel);
  await p.press(button(p, 'Approve ', task));
  assert.deepEqual(s.harness.tasks().map(x => x.title), ['From client Helper: Tide note']);
  p = await s.draw(panel);
  assert.equal(p.names.some(n => n.startsWith('Approve ')), false);
  // Who sent it, and what stands in its way, are part of what was shown.
  const { grant: brief } = s.access({ name: 'Short', days: 1, projectId: atlas.id, allProjects: undefined }), late = s.suggest(brief.id, 'propose_task', { title: 'Late note', goal: 'x' });
  p = await s.draw(panel);
  s.harness.run('UPDATE mcp_grants SET name=? WHERE id=?', 'Somebody', brief.id);
  await p.press(button(p, 'Deny ', late));
  assert.deepEqual([s.said.at(-1), s.harness.comms.requests().length], ['Refused: ' + MOVED, 1]);
  p = await s.draw(panel);
  assert.ok(button(p, 'Approve ', late));
  s.harness.now = () => Date.now() + 2 * DAY;
  await p.press(button(p, 'Deny ', late));
  assert.deepEqual([s.said.at(-1), s.harness.comms.requests().length], ['Refused: ' + MOVED, 1], 'the access ended after it was drawn');
  p = await s.draw(panel);
  assert.ok(!button(p, 'Approve ', late) && p.text.includes('This access has ended or was revoked, so what it proposed can no longer be approved.'));
  await p.press(button(p, 'Deny ', late));
  assert.equal(s.harness.comms.requests().length, 0);
  s.harness.now = () => Date.now();
  // A decision that does not say what was shown is none.
  const last = s.suggest(id, 'propose_task', { title: 'Another', goal: 'x' });
  for (const mark of [undefined, null, 1]) assert.throws(() => s.api.harnessMcpDecide(last, 'approve', mark), /^Error: A decision is for what was shown\. Read the proposal and decide it there\.$/);
  assert.throws(() => s.api.harnessMcpDecide(last, 'approve', 'f'.repeat(64)), e => e.message === MOVED);
  assert.equal(s.harness.comms.requests()[0].status, 'pending');
});

test('the calls are told newest first, without what was asked or answered, and the older ones are folded', async t => {
  const s = stage(t, 'liminal-ui-comms-calls-'), atlas = s.project(), { grant: { id } } = s.access({ projectId: atlas.id, allProjects: undefined });
  assert.ok((await s.draw()).lines.includes('No client has called yet.'));
  for (let i = 0; i < 12; i++) s.harness.comms.call(id, 'list_projects', {});
  assert.equal(s.harness.comms.call(id, 'list_projects', { project_id: 'private words' }).isError, true);
  const p = await s.draw(), older = p.fold('Earlier calls (3)');
  const calls = p.items.filter(x => x.includes(' · list projects · '));
  assert.equal(calls.length, 13);
  assert.match(calls[0], / · Helper · list projects · (refused|it failed)/);
  assert.match(calls[1], / · Helper · list projects · answered · .*\d+ bytes$/);
  assert.equal(older.querySelectorAll('li').length, 3);
  assert.equal(p.text.includes('private words'), false);
  // The record holds more than the page lists: the heading says how many of how many.
  for (let i = 0; i < 117; i++) { if (i === 60) { const at = Date.now() + 61000; s.harness.now = () => at; } s.harness.comms.call(id, 'list_projects', {}); }
  assert.equal(s.harness.comms.view().kept, 130);
  assert.equal((await s.draw()).fold('Earlier calls (the newest 90 of 120)').querySelectorAll('li').length, 90);
});

test('every connection says what it is and what is missing, and a button is there only when it opens something', async t => {
  const s = stage(t, 'liminal-ui-comms-links-'), links = s.api.harnessConnections();
  let p = await s.draw();
  for (const i of links.items) {
    assert.ok(p.text.includes(i.name + ' · ' + links.states[i.state]) && p.lines.includes(i.now), i.id);
    if (i.blocker) assert.ok(p.lines.includes('Missing: ' + i.blocker), i.id);
    const name = 'Open ' + i.where?.label + ' for ' + i.name;
    assert.equal(p.has(name), !!i.where && i.id !== 'clients', i.id);
    if (p.has(name)) { await p.press(name); assert.equal(s.opened.pop(), i.where.panel); }
  }
  s.panels(id => id !== 'lab');
  p = await s.draw();
  assert.deepEqual([p.has('Open Engineering Lab for GitHub'), p.has('Open Relay Tower for Workers on other devices')], [false, true]);
  // What only the window knows is handed in, and the page's list is the register's own.
  const told = new HarnessHub({ presence: () => ({ available: true, prefs: { on: true, world: false }, state: 'shown' }) });
  t.after(() => told.closeAll());
  const root = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-comms-told-')));
  const of = told.actions(() => ({ id: 'x', root, paused: true })).harnessConnections().items.find(i => i.id === 'discord-status');
  assert.equal(of.state, 'works');
});

test('the keyboard stays on its control when a live event draws the page again, and is never taken from elsewhere', async t => {
  const s = stage(t, 'liminal-ui-comms-keys-');
  const a = s.access({ name: 'Desk' }); await pause(); const b = s.access({ name: 'Desk' });
  const desk = 'Desk (' + b.grant.id.slice(0, 6) + ')'; // two of one name: each carries the start of its own id
  let p = await s.draw();
  p.button('Revoke ' + desk).focus();
  s.harness.comms.revoke(a.grant.id);
  p = await s.draw();
  assert.ok(s.keys.on === p.button('Revoke ' + desk), 'the same record, wherever it is on the page now');
  p.fold('What ' + desk + ' may do').querySelector('summary').focus();
  p = await s.draw();
  assert.ok(s.keys.on === p.fold('What ' + desk + ' may do').querySelector('summary'));
  const elsewhere = s.document.createElement('button'); s.document.body.append(elsewhere); elsewhere.focus();
  await s.draw();
  assert.ok(s.keys.on === elsewhere);
  // Also when it left the page while the new one was being made.
  p = s.now(); p.button('Revoke ' + desk).focus();
  await s.draw(async ctx => { const el = await commsPanel(ctx); elsewhere.focus(); return el; });
  assert.ok(s.keys.on === elsewhere, 'the keyboard went elsewhere meanwhile, and stays there');
});

test('a clock that was set back refuses an access for now: the page says so, keeps its Revoke, and nothing it proposed is decided by that', async t => {
  const s = stage(t, 'liminal-ui-comms-clock-'); s.project(); s.worker();
  const { grant: { id } } = s.access({ name: 'Desk' }), one = s.suggest(id, 'propose_task', { title: 'Tide note', goal: 'Write down the tide.' });
  const brief = s.access({ name: 'Short', days: 1 }), real = Date.now();
  s.harness.now = () => real - 600000;
  let p = await s.draw();
  for (const name of ['Revoke Desk', 'Revoke Short']) assert.ok(p.has(name), name);
  assert.equal(p.lines.filter(x => x === 'Refused for now: this computer’s clock was set back to before this access was given or last tried. It opens again when the clock is right.').length, 2);
  assert.doesNotMatch(p.text, /1970|ended by itself|No outside client has access/);
  const mark = s.harness.comms.requests()[0].mark, title = '“Desk”’s proposal of ' + s.harness.comms.requests()[0].what + ' (' + one.slice(0, 8) + ')';
  const why = 'This access is refused for now, because this computer’s clock was set back to before it was given or last tried. What it proposed can be approved when the clock is right again.';
  for (const panel of [commsPanel, approvalsPanel]) {
    p = await s.draw(panel);
    assert.ok(p.lines.includes(why)); assert.deepEqual([p.has('Approve ' + title), p.has('Deny ' + title)], [false, true]);
  }
  assert.throws(() => s.api.harnessMcpDecide(one, 'approve', mark), { message: why });
  assert.equal(s.harness.comms.requests()[0].status, 'pending', 'nothing was decided');
  // The clock is right again: all is as it was.
  s.harness.now = () => real + 1000;
  p = await s.draw();
  assert.doesNotMatch(p.text, /Refused for now/);
  await p.press('Approve ' + title);
  assert.match(s.said.at(-1), /^Approved\./);
  // One that ended is over, whatever the clock says after that.
  s.harness.now = () => real + 3 * DAY; assert.equal(s.harness.comms.authenticate(brief.secret), null);
  s.harness.now = () => real + 1000;
  p = await s.draw();
  assert.equal(p.has('Revoke Short'), false); assert.match(p.text, /Short[^]*ended by itself/);
});

test('what waits for the owner is one count, and every place that says how much waits takes it', async t => {
  const s = stage(t, 'liminal-ui-comms-count-'), app = fs.readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8'); s.project(); s.worker();
  const one = s.suggest(s.access().grant.id, 'propose_task', { title: 'Tide note', goal: 'x' });
  // The app's own text, run with the state it would have: the sign on the desk, what holds the screen saver back, and what is said before the shift ends.
  const from = app.indexOf('function buildingStatus(b){'), body = app.slice(from, app.indexOf('\n}\n', from) + 2), quit = /^ {4}approvals: (.+),$/m.exec(MAIN)[1], idle = { active: () => false };
  // Exercise both predicates used by idleCourt. OLED may cover an idle finder,
  // but a pending proposal must always keep the decision visible.
  const predicates = /const interrupted = [^;]+;\s+const blocked = [^;]+;/.exec(app)[0];
  const cover = /screensaver = idleCourt\(window, \(\) => (.+)\);/.exec(app)[1];
  const held = Function('arrival', 'finder', 'busy', 'drag', 'harnessView', 'currentDisplay', 'retro', predicates + 'return ' + cover);
  const guard = (h, finder = idle) => [0, 3].map(oledMinutes => held(idle, finder, false, null, h, () => ({ oledMinutes }), idle));
  const told = () => { const h = s.harness.state(); return [h.proposals, Function('harnessView', 'AGENT_STATUS', body + 'return buildingStatus')(h, {})({ kind: 'approval_desk' }), guard(h), Function('hub', 'worlds', 'return (' + quit + ')')({ worlds: new Map([['w', { harness: s.harness }]]) }, { activeId: 'w' })()]; };
  assert.deepEqual(told(), [1, { status: '1 waiting', alert: true }, [true, true], 1]);
  s.api.harnessMcpDecide(one, 'deny', s.harness.comms.requests()[0].mark);
  assert.deepEqual(told(), [0, { status: '0 waiting', alert: false }, [false, false], 0]);
  assert.deepEqual(guard(s.harness.state(), { active: () => true }), [true, false]);
});

test('two accesses of one name are told apart in what they propose, by the name that their Revoke has', async t => {
  const s = stage(t, 'liminal-ui-comms-twins-'); s.project(); s.worker();
  // A fixed, advancing fixture clock distinguishes the order of grants and proposals.
  // The two proposals below used to share a millisecond on fast runners.
  let now = s.harness.now();
  s.harness.now = () => now;
  const ids = [s.access().grant.id]; now++; ids.push(s.access().grant.id);
  const names = new Map(), sent = ids.map((id, i) => { now++; return s.suggest(id, 'propose_task', { title: 'Note ' + (i + 1), goal: 'Write it down.' }); });
  let p = await s.draw();
  for (const id of ids) names.set(id, p.names.find(n => /^Revoke Helper/.test(n) && p.button(n).getAttribute('data-at').startsWith(id)).slice('Revoke '.length));
  assert.deepEqual([...names.values()], ids.map(id => 'Helper (' + id.slice(0, 6) + ')'));
  const what = s.harness.comms.requests()[0].what, heads = look => [...look.el.querySelectorAll('strong')].map(x => x.textContent).filter(x => x.endsWith(' proposes ' + what));
  for (const panel of [commsPanel, approvalsPanel]) {
    p = await s.draw(panel);
    assert.deepEqual(heads(p), ids.map(id => '“' + names.get(id) + '” proposes ' + what));
    ids.forEach((id, i) => assert.ok(p.has('Approve “' + names.get(id) + '”’s proposal of ' + what + ' (' + sent[i].slice(0, 8) + ')')));
  }
  for (const id of sent) s.api.harnessMcpDecide(id, 'deny', s.harness.comms.requests().find(x => x.id === id).mark);
  for (const panel of [commsPanel, approvalsPanel]) {
    p = await s.draw(panel);
    ids.forEach((id, i) => assert.equal(p.items.filter(x => x.includes(' · “' + names.get(id) + '” proposed ') && x.includes('Note ' + (i + 1))).length, 1, names.get(id)));
  }
  // A genuine tie is legal. Communications uses the proposal insertion order;
  // Approval Office sorts equal waiting times by proposal ID. Both must keep identities exact.
  now++;
  const tied = ids.map((id, i) => s.suggest(id, 'propose_task', { title: 'Tied note ' + (i + 1), goal: 'Write it down.' }));
  assert.deepEqual(s.harness.comms.requests().map(r => r.at), [now, now]);
  const order = [0, 1].sort((a, b) => tied[a] < tied[b] ? -1 : 1);
  for (const [panel, indices] of [[commsPanel, [0, 1]], [approvalsPanel, order]]) {
    p = await s.draw(panel);
    assert.deepEqual(heads(p), indices.map(i => '“' + names.get(ids[i]) + '” proposes ' + what));
    ids.forEach((id, i) => assert.ok(p.has('Approve “' + names.get(id) + '”’s proposal of ' + what + ' (' + tied[i].slice(0, 8) + ')')));
  }
});

test('a long text of a client is reached by keyboard, has a name, and stays where it was read to when the page is drawn again', async t => {
  const s = stage(t, 'liminal-ui-comms-read-'); s.project();
  const { grant: { id } } = s.access(), content = 'The tide is in.\n'.repeat(400);
  const first = s.suggest(id, 'propose_file', { path: 'one.txt', content }); await pause(); s.suggest(id, 'propose_file', { path: 'two.txt', content });
  const texts = p => [...p.el.querySelectorAll('pre.comms-sent')];
  let p = await s.draw();
  assert.equal(texts(p).length, 2);
  for (const x of texts(p)) assert.deepEqual([x.getAttribute('tabindex'), x.getAttribute('role'), / of “Helper”’s proposal of .+ \([0-9a-f]{8}\)$/.test(x.getAttribute('aria-label'))], ['0', 'group', true]);
  const at = texts(p)[1].getAttribute('data-at');
  texts(p)[1].scrollTop = 900;
  // Kept under the id of the proposal: the one above it is decided meanwhile, and the place is not handed on.
  s.api.harnessMcpDecide(first, 'deny', s.harness.comms.requests()[0].mark);
  s.harness.comms.call(id, 'list_projects', {});
  p = await s.draw();
  assert.deepEqual(texts(p).map(x => [x.getAttribute('data-at'), x.scrollTop]), [[at, 900]]);
});

test('a redraw that fails while the access is given does not lose its secret', async t => {
  const s = stage(t, 'liminal-ui-comms-lost-'); s.project();
  const live = () => fill(s.holder, () => commsPanel(s.ctx), e => { const p = s.document.createElement('p'); p.textContent = e.message; return p; });
  await live(); await pause(5);
  const p = s.now();
  s.type(p.field('Name of the new access'), 'Helper'); s.tick(p.field('Tasks')); s.pick(p.field('What the new access covers'), 'Atlas');
  s.api.harnessComms = () => { throw Error('The world is busy.'); };
  // The redraw during the question fails, and the one after the access was given fails too.
  s.dialog.during = async () => { await live(); assert.equal(s.holder.textContent, 'The world is busy.'); };
  await p.press('Give access…');
  const secret = () => s.holder.querySelector('[aria-label="The secret"]')?.value;
  assert.ok(s.harness.comms.authenticate(secret() ?? ''), 'the access is given, and its secret is on the page');
  assert.deepEqual([showsOnce(s.holder), s.said.at(-1)], [true, 'Access given. Its secret is on this page, once.']);
});

test('giving access is asked in the system’s own dialog, with all that it opens, and a no or another world gives nothing', async t => {
  const s = stage(t, 'liminal-ui-comms-native-'), atlas = s.project('At\u202elas'), d = s.dialog;
  const input = { name: 'Hel\u200bper', capabilities: ['org.read', 'tasks.read', 'propose'], projectId: atlas.id, days: 1 }, none = () => assert.deepEqual(s.harness.comms.grants(), []);
  // What is wrong is refused before the owner is asked.
  for (const [bad, words] of [[{ ...input, name: '' }, /^Error: Give the access a name/], [{ ...input, capabilities: ['decide'] }, /^Error: Choose what the access may do/], [{ ...input, projectId: 'no' }, /^Error: No such project\.$/],
    [{ ...input, projectId: undefined }, /^Error: Choose one project/], [{ ...input, days: 0 }, /^Error: An access lasts/], [{ ...input, secret: 'mine' }, /^Error: An access has a name/], [null, /^Error: An access has a name/]]) await assert.rejects(d.grant(bad), words);
  assert.equal(d.asked.length, 0);
  d.answer = 1;
  assert.equal(await d.grant(input), null); none();
  const q = d.asked[0];
  assert.deepEqual([q.type, q.buttons, q.defaultId, q.cancelId], ['warning', ['Give access', 'Cancel'], 1, 1], 'Enter and Escape both say no');
  assert.equal(q.message, 'Give “Hel\\u{200b}per” access to the project “At\\u{202e}las”?');
  const words = id => { const c = CAPABILITIES.find(x => x.id === id); return '- ' + c.label + ': ' + c.words; };
  assert.equal(q.detail, ['The program that has this access can read:\n' + words('org.read') + '\n' + words('tasks.read'), 'It may suggest work. Nothing happens until you approve it. To suggest a workflow it must also have “Workflows”. When it covers all projects, it must also have “Projects” to suggest a task or a file.',
    'It may send what it reads to a cloud model. This app cannot see or stop that.', 'Whoever has the secret can use it. It ends after 1 day, or when you revoke it.'].join('\n\n'));
  await d.grant({ name: 'All', capabilities: CAPABILITIES.map(c => c.id), allProjects: true });
  assert.equal(d.asked[1].message, 'Give “All” access to all projects of this world, also those made later?');
  for (const c of CAPABILITIES.filter(c => c.id !== 'propose')) assert.ok(d.asked[1].detail.includes(words(c.id)), c.id);
  assert.match(d.asked[1].detail, /It has no end until you revoke it\.$/);
  await d.grant({ name: 'Suggests', capabilities: ['propose'], allProjects: true });
  assert.match(d.asked[2].detail, /^The program that has this access can read nothing with it\.\n\nIt may suggest work\./);
  assert.equal(d.asked[2].detail.includes('cloud'), false);
  none();
  // The world was changed while the question was on the screen.
  d.answer = 0; d.during = () => { d.worlds.activeId = 'another'; };
  await assert.rejects(d.grant(input), /^Error: The active world changed\. Open the Communications Center and make the access again\.$/); none();
  // The window has no other way: its own actions know no such thing, and the main process names it once.
  assert.equal(Object.hasOwn(new HarnessHub().actions(() => s.place), 'harnessMcpGrant'), false);
  assert.equal(MAIN.split('comms.create(').length, 2);
});

test('what a client does in a process of its own reaches the window once, and nothing of the window’s own is told twice', async t => {
  const root = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-comms-tail-'))), sent = [];
  const hub = new HarnessHub({ send: (id, e) => sent.push([id, e.type, e.data.outcome ?? e.data.state ?? null]) });
  t.after(() => { hub.closeAll(); });
  const w = hub.open('w', root, { paused: true }), other = new Harness(path.join(root, 'harness'), { attach: true });
  t.after(() => other.close());
  const { grant: { id } } = w.harness.comms.create({ name: 'Helper', capabilities: ['projects.read', 'propose'], allProjects: true });
  const own = [['w', 'mcp.grant', 'created']];
  w.tail.look();
  assert.deepEqual(sent, own);
  other.comms.call(id, 'list_projects', {});
  other.createProject({ name: 'Not about a client' });
  assert.deepEqual(sent, own, 'nothing is known of it yet');
  w.tail.look(); w.tail.look();
  assert.deepEqual(sent, [...own, ['w', 'mcp.call', 'ok']]);
  hub.close('w');
  other.comms.call(id, 'list_projects', {});
  assert.doesNotThrow(() => w.tail.look());
  assert.equal(sent.length, 2, 'a closed world is not read');
  // Opened again: what came before is not told as new, and every two seconds the window looks by itself.
  t.mock.timers.enable({ apis: ['setInterval'] });
  hub.open('w', root, { paused: true }).tail.look();
  assert.equal(sent.length, 2);
  other.comms.call(id, 'list_projects', {});
  t.mock.timers.tick(1999);
  assert.equal(sent.length, 2);
  t.mock.timers.tick(1);
  assert.deepEqual(sent.slice(2), [['w', 'mcp.call', 'ok']], 'also when the hour has its event already: every call is a row, not every call an event');
  assert.equal(other.get("SELECT COUNT(*) AS n FROM events WHERE type='mcp.call'").n, 1);
  t.mock.timers.tick(6000);
  assert.equal(sent.length, 3, 'and it is told once');
});

test('from the page to a real client and back: given, read, suggested, approved, revoked, refused', async t => {
  const s = stage(t, 'liminal-ui-comms-whole-');
  s.worker(); s.project();
  let p = await s.draw();
  s.type(p.field('Name of the new access'), 'Helper'); s.tick(p.field('Projects')); s.tick(p.field('Proposals')); s.pick(p.field('What the new access covers'), 'Atlas');
  await p.press('Give access…');
  const how = JSON.parse(s.now().field('The text for the client’s settings').value).mcpServers['liminal-os'];
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_') && k !== mcpServer.VARIABLE));
  const child = spawn(how.command, how.args, { env: { ...env, ...how.env }, stdio: ['pipe', 'pipe', 'inherit'] }), wants = new Map();
  t.after(() => child.kill());
  let rest = '', n = 0;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', d => { rest += d; for (let i; (i = rest.indexOf('\n')) >= 0; rest = rest.slice(i + 1)) { const m = JSON.parse(rest.slice(0, i)); wants.get(m.id)?.(m); } });
  const use = (name, args = {}) => new Promise(ok => { wants.set(++n, m => ok(m.result)); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method: 'tools/call',
    params: { name, arguments: args, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } } }) + '\n'); });
  assert.match((await use('list_projects')).content[0].text, /Atlas/);
  const { id: project } = s.harness.projects()[0];
  await use('propose_task', { project_id: project, title: 'Tide note', goal: 'Write down the tide.' });
  p = await s.draw();
  await p.press(p.names.find(x => x.startsWith('Approve Helper’s proposal of ') || x.startsWith('Approve “Helper”’s proposal of ')));
  assert.deepEqual(s.harness.tasks().map(x => x.title), ['From client Helper: Tide note']);
  p = await s.draw();
  await p.press('Revoke Helper');
  await (await s.draw()).press('Revoke Helper for good');
  assert.equal((await use('list_projects')).isError, true);
  child.stdin.end();
  assert.equal((await once(child, 'close'))[0], 0);
  assert.match((await s.draw()).items.find(x => x.includes(' · list projects · ')), /refused/);
});

// The same screen in the app itself: from the Hypernet, with the app's own page helpers.
test('the app opens the Communications Center from the Hypernet, hears a client of another process, and holds still while a secret is on the page', async t => {
  keepGlobals(t, 'window', 'document');
  const root = removeLater(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-ui-comms-app-')));
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  let live = null, looks = 0;
  const hub = new HarnessHub({ send: (worldId, event) => live?.({ worldId, event }) }), api = hub.actions(() => ({ id: 'w', root, paused: true }));
  const { harness, tail } = hub.open('w', root, { paused: true }), other = new Harness(path.join(root, 'harness'), { attach: true });
  t.after(() => { other.close(); hub.closeAll(); });
  api.harnessMcpGrant = native(harness, { root }).grant;
  const summary = { worldId: 'w', worldLabel: 'Mall', projects: [], receipts: [], jobs: [], events: [], paused: true };
  window.mall = { call: async (key, ...args) => { if (args.length > 3) throw Error('Unknown operation.'); if (key === 'harnessComms') looks++; return key === 'summary' ? { ...summary } : api[key](...args); }, onUpdate() {}, onHarness(fn) { live = fn; } };
  const desk = harness.comms.create({ name: 'Desk', capabilities: ['projects.read'], allProjects: true }).grant.id;
  await import('../src/ui/app.mjs?comms');
  const panel = document.getElementById('panel');
  const btn = name => [...panel.querySelectorAll('button')].find(b => b.textContent === name);
  const field = name => panel.querySelector('[aria-label="' + name + '"]');
  const until = async fn => {
    for (let i = 0; i < 400; i++) { if (fn()) return; await pause(5); }
    assert.fail(panel.textContent.slice(0, 1500) + ' | notice: ' + document.getElementById('notice').textContent);
  };
  await until(() => document.querySelector('#district-strip [data-district="hypernet"]'));
  document.querySelector('#district-strip [data-district="hypernet"]').click();
  await until(() => btn('Communications Center'));
  btn('Communications Center').click();
  await until(() => btn('Give access…'));
  assert.equal(panel.querySelector('h2').textContent, 'Communications Center');
  // A client is a program of its own. What it does is told to the window by the look into the record.
  assert.match(panel.textContent, /No client has called yet\./);
  other.comms.call(desk, 'list_projects', {});
  tail.look();
  await until(() => / · Desk · list projects · answered/.test(panel.textContent));
  // Given here: the secret stands, and a live event does not take it away.
  // Every node is looked up in a function of its own: the test must not be what keeps the page alive.
  const ask = called => {
    const name = field('Name of the new access'), can = field('Projects'), scope = field('What the new access covers'), options = [...scope.querySelectorAll('option')];
    name.value = called; name.dispatchEvent(new window.Event('input'));
    can.checked = true; can.dispatchEvent(new window.Event('change'));
    for (const o of options) o.removeAttribute('selected');
    options.at(-1).setAttribute('selected', ''); scope.dispatchEvent(new window.Event('change'));
    btn('Give access…').click();
  };
  ask('Helper');
  const standing = () => field('The secret')?.value;
  await until(() => standing() && btn('Revoke Helper'));
  const secret = standing();
  assert.match(secret, SECRET);
  await pause(400); // what the new access itself set off has passed
  const before = looks;
  other.comms.call(desk, 'list_projects', {});
  tail.look();
  await pause(400);
  assert.equal(standing(), secret);
  assert.equal(looks, before, 'the page is not even read again');
  const gone = (ref => () => !ref.deref())((() => new WeakRef(field('The secret')))());
  // Closed: nothing in the app holds on to it.
  [...panel.querySelectorAll('button')].find(b => /^Back to/.test(b.textContent)).click();
  await until(() => !btn('Give access…'));
  assert.equal(document.documentElement.outerHTML.includes(secret), false);
  const collect = (require('node:v8').setFlagsFromString('--expose-gc'), require('node:vm').runInNewContext('gc'));
  for (let i = 0; i < 40 && !gone(); i++) { await pause(10); collect(); }
  assert.ok(gone(), 'the page that showed it is let go');
  document.querySelector('#district-strip [data-district="hypernet"]').click();
  await until(() => btn('Communications Center'));
  btn('Communications Center').click();
  await until(() => btn('Revoke Helper'));
  assert.ok(!field('The secret'));
  // Put away by the owner, the page is drawn as it is now and hears clients again.
  ask('Second');
  await until(() => standing() && btn('Revoke Second'));
  const second = standing();
  btn('Put the secret away').click();
  await until(() => btn('Revoke Second') && !field('The secret'));
  assert.equal(document.documentElement.outerHTML.includes(second), false);
  other.comms.call(desk, 'list_projects', {});
  tail.look();
  await until(() => / · Desk · list projects · answered/.test(panel.textContent) && [...panel.querySelectorAll('li')].filter(x => x.textContent.includes(' · list projects · ')).length === 3);
  // What a client suggests waits for the owner, and the rest of the window says so too.
  const facts = () => document.querySelector('.world-facts').textContent, strip = () => document.querySelector('#district-strip [data-district="nexus"]').getAttribute('title');
  assert.match(facts(), /Nothing is waiting for you/);
  harness.createProject({ name: 'Atlas' });
  const third = harness.comms.create({ name: 'Third', capabilities: ['propose'], allProjects: true }).grant.id;
  assert.match(other.comms.call(third, 'propose_memory', { project_id: harness.projects()[0].id, title: 'Tide note', text: 'x' }).text, /^Waiting for the owner/);
  tail.look();
  await until(() => /Suggestions that wait for you \(1\)/.test(panel.textContent));
  assert.match(facts(), /1 approval waiting for you/); assert.match(strip(), / · 1 approval waiting for you$/);
  // Text that is selected is being read: the page stays until it is let go.
  await pause(400);
  const page = () => panel.querySelector('.comms'), kept = page(), select = isCollapsed => { document.getSelection = () => ({ isCollapsed, anchorNode: page().querySelector('p').firstChild }); };
  select(false);
  const read = looks;
  other.comms.call(desk, 'list_projects', {}); tail.look();
  await pause(400);
  assert.ok(page() === kept && looks === read, 'nothing is read or drawn under a selection');
  select(true);
  other.comms.call(desk, 'list_projects', {}); tail.look();
  await until(() => page() && page() !== kept);
});

test('a redraw nobody asked for is set aside while something is shown once, and one the person asked for is not', async t => {
  keepGlobals(t, 'document');
  const { document } = parseHTML('<main></main>');
  globalThis.document = document;
  const holder = document.querySelector('main'), make = (word, once) => () => { const p = document.createElement('section'); p.textContent = word; if (once) p.setAttribute('data-once', ''); return p; };
  await fill(holder, make('secret', true));
  assert.equal(showsOnce(holder), true);
  await fill(holder, make('live'), undefined, () => typingIn(holder) || showsOnce(holder));
  assert.equal(holder.textContent, 'secret');
  await fill(holder, make('asked'));
  assert.deepEqual([holder.textContent, showsOnce(holder)], ['asked', false]);
  // The app hands exactly this to every section it mounts.
  assert.match(fs.readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8'), /busy\?undefined:\(\)=>typingIn\(holder\)\|\|readingIn\(holder\)\|\|showsOnce\(holder\)/);
});
