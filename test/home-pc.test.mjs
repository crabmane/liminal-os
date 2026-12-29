// NIGHTDESK, the PC in the owner's room: the shell and its own four programs, against a pretend host.
import { holdOf } from '../src/core/hold.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { createPc } from '../src/ui/home/pc.mjs';
import { honesty } from '../src/ui/home/apps/chat.mjs';
import { goalOf, titleOf } from '../src/core/home/talk.mjs';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (ok, label) => { for (let i = 0; i < 200; i++) { if (ok()) return; await tick(5); } assert.fail(label); };
let worlds = 0;

function room(over = {}) {
  const { window, document } = parseHTML('<!doctype html><body><div class="home-pc"></div></body>');
  const root = document.querySelector('.home-pc');
  const agent = (id, name, o = {}) => ({ id, name, profession: 'Archivist', state: 'idle', providerLabel: 'Claude Code', provider: { kind: 'claude-code' }, scripted: false, avatar: {}, ...o });
  const h = {
    doc: document, root, window, calls: [], said: [], opened: [], closedCount: 0, fail: {}, hold: {},
    agents: [agent('a1', 'June'), agent('a2', 'Moss', { scripted: true, providerLabel: 'Scripted demo', provider: { kind: 'scripted' } })],
    projects: [{ id: 'pr', name: 'Room chats' }], approvals: [], routes: [], tasks: {}, talks: {}, lines: [],
    st: { desk: { name: 'NIGHTDESK', paper: 'skyline', accent: 'amber', scan: true, picture: null, icons: {} }, pictures: [], notes: [{ id: 'n1', title: 'First', text: 'one' }] },
    // The world's name keeps one test's drafts apart from another's.
    d: { worldLabel: 'w' + ++worlds, projectId: 'pr', crew: [{ id: 'c1', label: 'Ada', role: 'Builder' }, { id: 'a1', label: 'June', role: 'AI', agent: true }], paused: false },
    async call(name, ...args) {
      h.calls.push([name, ...args]);
      if (h.fail[name]) throw Error(h.fail[name]);
      if (h.hold[name]) await h.hold[name](args);
      if (name === 'harnessState') return { agents: h.agents, projects: h.projects, approvals: h.approvals };
      if (name === 'harnessModels') return { routes: h.routes, moved: [] };
      if (name === 'homeTalks') return [...(h.talks[args[0]] ?? [])];
      if (name === 'harnessTask') { if (!h.tasks[args[0]]) throw Error('No such task.'); return { task: { ...h.tasks[args[0]] }, messages: [], calls: [] }; }
      if (name === 'harnessTaskCreate') { const t = { id: 't' + (Object.keys(h.tasks).length + 1), status: 'running' }; h.tasks[t.id] = t; return { ...t }; }
      if (name === 'homeTalkKeep') { (h.talks[args[1]] ??= []).push({ taskId: args[0], message: args[2], sentAt: '2001-01-01T10:00:00Z' }); return []; }
      if (name === 'homeTalkForget') { h.talks[args[0]] = []; return []; }
      if (name === 'harnessProjectCreate') { const p = { id: 'new', name: args[0].name }; h.projects = [p]; return p; }
      if (name === 'harnessDecide' || name === 'harnessCancel') return {};
      if (name === 'homeDesk') return { ...h.st.desk, ...args[0] };
      if (name === 'homeNoteSave') { const id = args[0].id ?? 'n9', note = { id, title: args[0].title, text: args[0].text }; return { id, notes: [...h.st.notes.filter((n) => n.id !== id), note] }; }
      if (name === 'homeNoteRemove') return { notes: h.st.notes.filter((n) => n.id !== args[0]) };
      if (name === 'crewChatLog') return [...h.lines];
      if (name === 'models') return [{ name: 'llama3.2:3b' }];
      if (name === 'crewChat') { h.lines.push({ who: 'you', text: args[2].text, route: args[2].route, model: 'm' }, { who: 'crew', text: 'Lamps held.', route: args[2].route, model: 'm' }); return { route: args[2].route, model: 'm', log: h.lines }; }
      throw Error('unexpected ' + name);
    },
    say: (t) => h.said.push(t), data: () => h.d, state: () => h.st, changed: (part) => Object.assign(h.st, part), hang() {},
    open: (id) => h.opened.push(id), hasPanel: (id) => id === 'command', still: () => true, closed: () => h.closedCount++,
    ...over,
  };
  h.pc = createPc(h);
  h.$ = (s) => root.querySelector(s);
  h.button = (label, within = root) => [...within.querySelectorAll('button')].find((b) => b.textContent === label);
  h.fire = (node, type, props = {}) => { const e = new window.Event(type, { bubbles: true, cancelable: true }); for (const [k, value] of Object.entries(props)) Object.defineProperty(e, k, { value }); node.dispatchEvent(e); return e; };
  h.type = (node, value) => { node.value = value; h.fire(node, 'input'); };
  h.sent = (name) => h.calls.filter((c) => c[0] === name);
  return h;
}
const event = (h, taskId) => h.pc.heard({ worldId: 'w', event: { type: 'task.status', agentId: 'a1', taskId, data: {} } });
const chatOpen = async (h, id = 'a1') => {
  h.pc.show('chat', id);
  await until(() => h.$('.pc-log')?.textContent.includes('Say hello'), 'the conversation');
  return h.$('[data-app="chat"] textarea');
};

test('the PC starts with a start screen, every program opens, and standing up leaves no timer', async () => {
  const before = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
  const h = room({ still: () => false });
  h.pc.show('notes');
  assert.match(h.$('.pc-boot').textContent, /Press any key/);
  assert.equal(h.$('[data-app="notes"]'), null, 'nothing opens behind the start screen');
  const key = h.fire(h.$('.pc-boot'), 'keydown', { key: 'x' });
  assert.equal(key.defaultPrevented, true);
  assert.equal(h.$('.pc-boot'), null);
  assert.ok(h.$('[data-app="notes"]'));
  for (const id of ['chat', 'control', 'station']) { h.fire(h.$(`[data-start="${id}"]`), 'click'); assert.ok(h.$(`[data-app="${id}"]`), id); }
  assert.ok(h.$('[data-icon="note:n1"]'), 'a saved note has its own icon');
  h.fire(h.$('[data-panel="command"]'), 'click');
  assert.deepEqual(h.opened, ['command']);
  assert.equal(h.pc.active(), false);
  h.pc.show();
  h.fire(h.button('Stand up'), 'click');
  assert.equal(h.closedCount, 1);
  assert.equal(h.root.hidden, true);
  assert.equal(h.root.children.length, 0);
  await tick();
  assert.equal(process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length, before, 'no timer is left');
});

test('icons open with Enter, Escape closes the menu, then the window, then the PC', () => {
  const h = room();
  h.pc.show();
  h.fire(h.$('[data-icon="control"]'), 'keydown', { key: 'Enter' });
  assert.ok(h.$('[data-app="control"]'));
  h.fire(h.button('Start'), 'click');
  const esc = () => h.fire(h.$('.pc-screen'), 'keydown', { key: 'Escape' });
  esc(); assert.equal(h.$('.pc-menu').hidden, true); assert.ok(h.$('[data-app="control"]'));
  esc(); assert.equal(h.$('[data-app="control"]'), null);
  esc(); assert.equal(h.closedCount, 1);
});
test('the Finder\'s key and F6 pass through the PC, every other key stays in it', () => {
  const h = room(), heard = []; h.root.parentNode.addEventListener('keydown', (e) => heard.push(e.key)); h.pc.show(); const at = h.$('.pc-screen');
  h.fire(at, 'keydown', { key: 'k', ctrlKey: true }); h.fire(at, 'keydown', { key: 'F6' }); h.fire(at, 'keydown', { key: 'k' }); h.fire(at, 'keydown', { key: 'c' }); assert.deepEqual(heard, ['k', 'F6']); h.pc.hide();
});

test('a message to an agent becomes its task, and its state is followed to the answer', async () => {
  const h = room();
  h.pc.show();
  h.tasks.old = { id: 'old', status: 'done', result: '<img src=x onerror=alert(1)> all quiet' };
  h.talks.a1 = [{ taskId: 'old', message: 'Anything new?', sentAt: '2001-01-01T09:00:00Z' }, { taskId: 'gone', message: 'Before', sentAt: '2001-01-01T09:30:00Z' }];
  h.pc.show('chat', 'a1');
  await until(() => h.$('.pc-log').textContent.includes('all quiet'), 'the earlier turn');
  const log = () => h.$('.pc-log').textContent;
  assert.equal(h.$('.pc-log img'), null, 'markup from an agent stays text');
  assert.match(log(), /<img src=x/);
  assert.match(log(), /no longer in the record/);
  assert.match(h.$('.pc-where').textContent, /Claude Code.*Anthropic/);
  const box = h.$('[data-app="chat"] textarea');
  h.type(box, 'Water the plants');
  h.fire(box, 'keydown', { key: 'Enter' });
  await until(() => h.sent('homeTalkKeep').length, 'the message is sent');
  const earlier = [{ message: 'Anything new?', reply: h.tasks.old.result }];
  assert.deepEqual(h.sent('harnessTaskCreate')[0][1], { projectId: 'pr', agentId: 'a1', title: titleOf('Water the plants'), goal: goalOf('Water the plants', earlier) });
  const [, taskId, agentId, message] = h.sent('homeTalkKeep')[0];
  assert.deepEqual([agentId, message], ['a1', 'Water the plants']);
  await until(() => /June is thinking/.test(log()), 'running');
  assert.equal(box.value, '');

  h.type(box, 'half a thought');
  h.tasks[taskId].status = 'approval';
  h.approvals = [{ id: 'ap', taskId, agentId: 'a1', tool: 'write_file', summary: 'write_file plants.md' }];
  event(h, taskId);
  await until(() => /June asks to write a file/.test(log()), 'approval');
  assert.match(log(), /plants\.md/);
  assert.ok(h.button('Deny'));
  assert.equal(h.$('[data-app="chat"] textarea'), box, 'the box is not replaced');
  assert.equal(box.value, 'half a thought');
  h.fire(h.button('Approve this write'), 'click');
  await until(() => h.sent('harnessDecide').length, 'decided');
  assert.deepEqual(h.sent('harnessDecide')[0], ['harnessDecide', 'ap', 'approved']);
  h.fire(h.button('Stop'), 'click');
  await until(() => h.sent('harnessCancel').length, 'stopped');

  h.approvals = [];
  h.tasks[taskId] = { id: taskId, status: 'done', result: 'Watered.' };
  event(h, taskId);
  await until(() => /Watered\./.test(log()), 'done');

  h.fire(h.button('Clear this chat'), 'click');
  assert.equal(h.sent('homeTalkForget').length, 0, 'the first press only asks');
  h.fire(h.button('Press again to clear'), 'click');
  await until(() => /Say hello/.test(log()), 'cleared');
  assert.match(h.$('[data-app="chat"] .pc-status').textContent, /Command Mode still keeps/);
  h.pc.hide();
});

test('a failed answer, a refused send, a paused station and a kept draft', async () => {
  const h = room();
  h.d.paused = true;
  h.d.hold = holdOf({ safe: true });
  h.pc.show();
  let box = await chatOpen(h);
  assert.match(h.$('.pc-notice').textContent, /Safe mode holds agents until the app is restarted\. Your message waits in the queue/);
  assert.doesNotMatch(h.$('.pc-notice').textContent, /Dispatch is stopped/);
  h.fail.harnessTaskCreate = 'That agent is held.';
  h.type(box, 'Hello there');
  h.fire(h.button('Send'), 'click');
  await until(() => h.said.includes('That agent is held.'), 'the refusal is said');
  assert.equal(h.$('[data-app="chat"] .pc-status').textContent, 'That agent is held.');
  assert.equal(box.value, 'Hello there');

  h.fire(h.$('[data-contact="a2"]'), 'click');
  assert.match(h.$('.pc-where').textContent, /Scripted \(not AI\).*does not read your words/);
  assert.match(h.$('[data-contact="a2"]').textContent, /scripted \(not AI\)/);
  h.fire(h.$('[aria-label="Close Switchboard"]'), 'click');
  box = await chatOpen(h, 'a1');
  assert.equal(box.value, 'Hello there', 'the draft survives closing the window');

  delete h.fail.harnessTaskCreate;
  h.fire(h.button('Send'), 'click');
  await until(() => h.sent('homeTalkKeep').length, 'sent');
  const taskId = h.sent('homeTalkKeep')[0][1];
  h.tasks[taskId] = { id: taskId, status: 'failed', error: 'The model did not answer.' };
  event(h, taskId);
  await until(() => h.$('.pc-log').textContent.includes('The model did not answer.'), 'failed');
  h.pc.hide();
});

test('no agents and no project say what to do', async () => {
  const h = room();
  h.agents = [];
  h.d.crew = [];
  h.pc.show('chat');
  await until(() => h.button('Open Command Mode'), 'no agents');
  h.fire(h.button('Open Command Mode'), 'click');
  assert.deepEqual(h.opened, ['command']);

  const g = room();
  g.projects = [];
  g.pc.show('chat', 'a1');
  await until(() => g.button('Make a place for our chats'), 'no project');
  g.fire(g.button('Make a place for our chats'), 'click');
  await until(() => g.sent('harnessProjectCreate').length && !g.button('Make a place for our chats'), 'made');
  assert.deepEqual(g.sent('harnessProjectCreate')[0][1], { name: 'Room chats' });
  g.pc.hide();
});

test('crew chat sends one approved message through the chosen route', async () => {
  const h = room();
  h.pc.show();
  const box = await chatOpen(h, 'a1');
  h.fire(h.$('[data-contact="c1"]'), 'click');
  h.type(box, 'How was the shift?');
  assert.equal(h.button('Approve and send to Local Ollama').disabled, true, 'no model, no send');
  h.fire(h.button('Find installed models'), 'click');
  await until(() => h.$('[aria-label="Chat model"]'), 'models');
  h.fire(h.button('Approve and send to Local Ollama'), 'click');
  await until(() => h.$('.pc-log').textContent.includes('Lamps held.'), 'reply');
  assert.deepEqual(h.sent('crewChat')[0].slice(1), ['pr', 'c1', { text: 'How was the shift?', route: 'ollama', model: 'llama3.2:3b', approved: true }]);
  assert.equal(box.value, '');
  h.pc.hide();
});

test('notes save by themselves and on close, keep what was refused, and are removed on a second press', async () => {
  const h = room();
  h.pc.show('notes');
  const win = () => h.$('[data-app="notes"]');
  const [title, text] = [win().querySelector('input'), win().querySelector('textarea')];
  assert.equal(title.value, 'First');
  h.type(text, 'one and two');
  await until(() => h.sent('homeNoteSave').length, 'saved after the typing stops');
  assert.deepEqual(h.sent('homeNoteSave')[0][1], { id: 'n1', title: 'First', text: 'one and two' });
  await until(() => win().textContent.includes('Saved'), 'says saved');

  h.fire(h.button('New note'), 'click');
  h.fire(win().querySelector('[aria-label="Close Notes"]'), 'click');
  await tick(5);
  assert.equal(h.sent('homeNoteSave').length, 1, 'an empty untitled note is not saved');

  h.pc.show('notes');
  h.fire(h.button('New note'), 'click');
  h.fail.homeNoteSave = 'The PC keeps 60 notes. Remove one first.';
  h.type(win().querySelector('textarea'), 'do not lose me');
  h.fire(win().querySelector('[aria-label="Close Notes"]'), 'click');
  await until(() => h.said.includes(h.fail.homeNoteSave), 'the refusal is said');
  h.pc.show('notes');
  assert.equal(win().querySelector('textarea').value, 'do not lose me');
  delete h.fail.homeNoteSave;

  h.fire(h.$('[data-note="n1"]'), 'click');
  h.fire(h.button('Remove'), 'click');
  assert.equal(h.sent('homeNoteRemove').length, 0);
  h.fire(h.button('Press again to remove'), 'click');
  await until(() => h.sent('homeNoteRemove').length, 'removed');
  assert.equal(h.sent('homeNoteRemove')[0][1], 'n1');
  h.pc.hide();
});

test('the control panel saves through homeDesk and tells the room', async () => {
  const h = room();
  h.pc.show('control');
  h.fire(h.$('[data-accent="mint"]'), 'click');
  await until(() => h.st.desk.accent === 'mint', 'accent');
  h.fire(h.button('Tidy icons'), 'click');
  await until(() => h.sent('homeDesk').length === 2, 'tidied');
  assert.deepEqual(h.sent('homeDesk')[1][1], { icons: {} });
  h.pc.hide();
});

// A door a test holds shut until it lets the answer through.
const gate = () => { let let_; const p = new Promise((r) => { let_ = r; }); return { wait: () => p, open: let_ }; };

test('a late answer never shows in another agent\'s conversation, and a send is not covered by an older read', async () => {
  const h = room(); h.pc.show();
  h.talks.a2 = [{ taskId: 'm1', message: 'Moss, hello', sentAt: '2001-01-01T09:00:00Z' }]; h.tasks.m1 = { id: 'm1', status: 'done', result: 'Moss here.' };
  const box = await chatOpen(h, 'a1'), log = () => h.$('.pc-log').textContent;
  // June's message is on its way while Moss's conversation is being read.
  const task = gate(), talks = gate();
  h.hold.harnessTaskCreate = task.wait; h.type(box, 'For June'); h.fire(h.button('Send'), 'click');
  await until(() => h.sent('harnessTaskCreate').length, 'asked');
  h.hold.homeTalks = (args) => (args[0] === 'a2' ? talks.wait() : null);
  h.fire(h.$('[data-contact="a2"]'), 'click'); task.open();
  await until(() => h.sent('homeTalkKeep').length, 'kept'); await tick(5);
  assert.doesNotMatch(log(), /For June/); talks.open();
  await until(() => /Moss here/.test(log()), 'Moss'); assert.doesNotMatch(log(), /For June/);
  h.fire(h.$('[data-contact="a1"]'), 'click'); await until(() => /For June/.test(log()), 'June has it');
  // An old reading that ends after a send does not take the message away again.
  const old = gate(); h.hold = { homeTalks: old.wait };
  h.fire(h.$('[data-contact="a2"]'), 'click'); h.fire(h.$('[data-contact="a1"]'), 'click'); await tick(5); old.open(); h.hold = {};
  await until(() => /For June/.test(log()), 'read again'); h.pc.hide();
});

test('a crew message on its way is not sent twice from a window opened again, and leaves the box when it is answered', async () => {
  const h = room(); h.pc.show(); let box = await chatOpen(h, 'a1');
  h.fire(h.$('[data-contact="c1"]'), 'click'); const route = h.$('[aria-label="Model route"]'); Object.defineProperty(route, 'value', { value: 'claude-code' }); h.fire(route, 'change');
  const reply = gate(); h.hold.crewChat = reply.wait; h.type(box, 'Still there?'); h.fire(h.button('Approve and send to Claude Code'), 'click');
  await until(() => h.sent('crewChat').length, 'sent');
  h.fire(h.$('[aria-label="Close Switchboard"]'), 'click'); h.pc.show('chat', 'c1');
  await until(() => h.$('.pc-log')?.textContent.includes('Say hello'), 'open again');
  box = h.$('[data-app="chat"] textarea'); assert.equal(box.value, 'Still there?'); assert.equal(h.button('Approve and send to Claude Code').disabled, true);
  h.fire(box, 'keydown', { key: 'Enter' }); reply.open();
  await until(() => h.$('.pc-log').textContent.includes('Lamps held.'), 'answered'); assert.equal(box.value, ''); assert.equal(h.sent('crewChat').length, 1); h.pc.hide();
});

test('a program never saves into another world: the note is kept for its own', async () => {
  const h = room(); h.d.worldId = 'one'; h.pc.show('notes');
  h.type(h.$('[data-app="notes"] textarea'), 'only for one'); h.d.worldId = 'two'; h.pc.hide(); await tick(5);
  assert.equal(h.sent('homeNoteSave').length, 0); assert.match(h.said.join(' '), /another world now/);
  h.pc.show('notes'); assert.equal(h.$('[data-app="notes"] textarea').value, 'one', 'world two has its own note n1'); h.pc.hide();
  h.d.worldId = 'one'; h.pc.show('notes'); assert.equal(h.$('[data-app="notes"] textarea').value, 'only for one');
  await until(() => h.sent('homeNoteSave').length, 'saved at home'); assert.equal(h.sent('homeNoteSave')[0][1].text, 'only for one'); h.pc.hide();
});

test('the chat says where a message goes', () => {
  const of = (provider, providerLabel = 'x') => honesty({ provider, providerLabel });
  assert.match(of({ kind: 'ollama', model: 'q', endpoint: 'http://127.0.0.1:11434' }), /Ollama on this computer/);
  assert.match(of({ kind: 'magnitude', model: 'q' }), /Magnitude on this computer/);
  assert.match(of({ kind: 'openai-compatible', endpoint: 'http://127.0.0.1:8080/v1', remote: false }), /127\.0\.0\.1:8080 on this computer/);
  assert.match(of({ kind: 'openai-compatible', endpoint: 'https://models.example/v1', remote: true }), /go to models\.example, which is not this computer/);
  assert.match(of({ kind: 'claude-code', model: '' }), /Anthropic under your sign-in/);
  const far = of({ kind: 'worker', provider: { kind: 'ollama', model: 'q', endpoint: 'http://127.0.0.1:11434' } }); assert.match(far, /another machine/); assert.doesNotMatch(far, /this computer/);
  assert.match(honesty({ scripted: true }), /not AI/);
  // Somebody who may stand in for it is named, and where they are.
  const here = { provider: { kind: 'ollama', model: 'q', endpoint: 'http://127.0.0.1:11434' }, providerLabel: 'ollama q' };
  assert.match(honesty(here, { fallbacks: [{ where: 'here', label: 'magnitude m', place: 'on this computer' }, { where: 'cloud', label: 'Claude Code sonnet', place: 'at a service on the internet' }] }), /If it cannot be reached, your message goes to Claude Code sonnet at a service on the internet instead/);
  assert.doesNotMatch(honesty(here, { fallbacks: [{ where: 'here', label: 'magnitude m', place: 'on this computer' }] }), /cannot be reached/); assert.match(honesty(here, null), /Model Lab lists who else/);
});

test('an approval names what is asked for, rings once, and focus stays on a control that is drawn again', async () => {
  const h = room(); h.pc.show(); const box = await chatOpen(h, 'a1');
  h.type(box, 'Run it'); h.fire(h.button('Send'), 'click'); await until(() => h.sent('homeTalkKeep').length, 'sent'); const id = h.sent('homeTalkKeep')[0][1];
  h.fire(h.$('[data-contact="a2"]'), 'click'); h.fire(h.$('[data-start="station"]'), 'click');
  h.tasks[id].status = 'approval'; h.approvals = [{ id: 'ap', taskId: id, agentId: 'a1', tool: 'run_command', summary: 'npm test' }]; event(h, id);
  const chat = () => h.$('[data-task="chat"]').classList; await until(() => chat().contains('pc-alert'), 'it rings');
  h.fire(h.$('[data-task="chat"]'), 'click'); assert.equal(chat().contains('pc-alert'), false); h.fire(h.$('[data-start="station"]'), 'click');
  event(h, id); await tick(320); assert.equal(chat().contains('pc-alert'), false, 'the same question does not ring again');
  h.fire(h.$('[data-task="chat"]'), 'click'); h.fire(h.$('[data-contact="a1"]'), 'click'); await until(() => h.button('Approve run command'), 'the question');
  let held = h.button('Stop'); Object.defineProperty(h.doc, 'activeElement', { configurable: true, get: () => held }); h.window.HTMLElement.prototype.focus = function () { held = this; };
  h.fire(h.button('Approve run command'), 'click'); await until(() => h.sent('harnessDecide').length, 'decided');
  h.tasks[id].status = 'running'; h.approvals = []; event(h, id); await until(() => /is thinking/.test(h.$('.pc-log').textContent), 'goes on');
  assert.ok(held.isConnected && held.textContent === 'Stop', 'focus is on the new Stop button'); assert.match(h.$('[data-app="chat"] .pc-status').textContent, /Use of run command approved/); h.pc.hide();
});

// The page's own idea of what has the focus, which the stand-in page does not keep.
const focused = (h) => { let held = h.doc.body; Object.defineProperty(h.doc, 'activeElement', { configurable: true, get: () => (held?.isConnected ? held : h.doc.body) }); h.window.HTMLElement.prototype.focus = function () { if (!this.closest('[hidden]')) held = this; }; return () => h.doc.activeElement; };

test('the message box has the keyboard once it is there, a held task says why it waits, and a stand-in is named', async () => {
  const h = room(), at = focused(h); h.routes = [{ agentId: 'a1', fallbacks: [{ where: 'cloud', label: 'Claude Code opus', place: 'at a service on the internet' }] }];
  h.pc.show(); await chatOpen(h, 'a1'); assert.equal(at(), h.$('[data-app="chat"] textarea')); await until(() => /Claude Code opus at a service/.test(h.$('.pc-where').textContent), 'the stand-in');
  h.type(at(), 'Hello'); h.fire(h.button('Send'), 'click'); await until(() => h.sent('homeTalkKeep').length, 'sent'); const id = h.sent('homeTalkKeep')[0][1];
  h.tasks[id].status = 'queued'; h.agents[0].state = 'blocked'; event(h, id); await until(() => /a spending limit is reached/.test(h.$('.pc-log').textContent), 'held'); h.agents[0].state = 'idle'; event(h, id); await until(() => /will start soon/.test(h.$('.pc-log').textContent), 'free again'); h.pc.hide();
});
test('a send that fails after its window was closed is still said', async () => {
  const h = room(); h.pc.show(); const box = await chatOpen(h, 'a1'), g = gate(); h.hold.harnessTaskCreate = async () => { await g.wait(); throw Error('That agent is held.'); };
  h.type(box, 'Hello'); h.fire(h.button('Send'), 'click'); await until(() => h.sent('harnessTaskCreate').length, 'asked'); h.fire(h.$('[aria-label="Close Switchboard"]'), 'click'); g.open(); await until(() => h.said.includes('June: That agent is held.'), 'said'); h.pc.hide();
});
test('picking a note keeps the focus in the list', () => {
  const h = room(), at = focused(h); h.st.notes.push({ id: 'n2', title: 'Second', text: 'two' }); h.pc.show('notes'); h.$('[data-note="n2"]').focus(); h.fire(h.$('[data-note="n2"]'), 'click');
  assert.equal(at().getAttribute('data-note'), 'n2'); assert.equal(at().getAttribute('aria-pressed'), 'true'); h.pc.hide();
});
