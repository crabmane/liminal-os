// Claude chat: each turn is a brokered agent task; live steps are stored without file contents;
// later turns carry the conversation; one reply per turn. A fake runner stands in for Claude Code.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { MAX_HISTORY } = require('../src/kernel/chat');

const SECRET = 'TOKEN-1234-do-not-leak';
const reply = (obj) => ({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify(obj), usage: { input_tokens: 10, output_tokens: 5 } });

function setup(script) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-chat-'));
  const proj = path.join(base, 'demo');
  fs.mkdirSync(proj);
  fs.writeFileSync(path.join(proj, 'README.md'), `# Demo\n${SECRET}\n`);
  const inputs = [];
  const runCli = async (o) => { inputs.push(o.input); const next = script.shift(); if (!next) throw new Error('script exhausted'); return typeof next === 'function' ? next(o) : next; };
  const k = new Kernel({ dataDir: path.join(base, 'data'), runCli, findCli: () => 'C:/fake/claude.exe' });
  const events = [];
  k.onEvent((e) => events.push(e));
  const p = k.addProject(proj);
  const settle = async () => { for (let i = 0; i < 30 && k.tasks.running.size; i++) await k.tasks.drain(); };
  return { k, p, inputs, events, settle, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

test('a turn runs as an agent task, shows its steps live without file contents, and answers once', async () => {
  const { k, p, inputs, events, settle, done } = setup([
    reply({ action: 'tool', tool: 'fs_read', input: { path: 'README.md' } }),
    reply({ action: 'answer', text: 'It is a demo.' }),
  ]);
  const { chatId, taskId } = k.chat.send({ projectId: p.id, text: 'What is in this project?' });
  await settle();
  const t = k.tasks.get(taskId);
  assert.equal(t.status, 'done', t.error);
  assert.deepEqual([t.kind, t.options.goal, t.options.chatId], ['agent', 'What is in this project?', chatId]);
  const { chat, messages } = k.chat.get(chatId);
  assert.equal(chat.title, 'What is in this project?');
  assert.deepEqual(messages.map((m) => [m.role, m.text]), [
    ['user', 'What is in this project?'], ['step', 'Thinking…'], ['step', 'Reading README.md'], ['step', `→ ${`# Demo\n${SECRET}\n`.length} characters`], ['assistant', 'It is a demo.']]);
  assert.match(inputs[1], new RegExp(SECRET), 'the model itself does read the file');
  const shown = JSON.stringify(messages) + JSON.stringify(events.filter((e) => e.type === 'task.progress' || e.type === 'chat.updated'));
  assert.ok(!shown.includes(SECRET), 'file contents never reach chat messages or progress events');
  assert.ok(events.some((e) => e.type === 'task.progress' && e.data.phase === 'tool' && e.data.tool === 'fs_read'));
  done();
});

test('the second turn carries the conversation; a turn while one runs is refused', async () => {
  const { k, p, inputs, settle, done } = setup([
    reply({ action: 'answer', text: 'Hello! It is a demo.' }),
    reply({ action: 'answer', text: 'You asked what it is.' }),
  ]);
  const a = k.chat.send({ projectId: p.id, text: 'Hi, what is this?' });
  assert.throws(() => k.chat.send({ chatId: a.chatId, projectId: p.id, text: 'again' }), /Wait for the current reply/);
  await settle();
  const b = k.chat.send({ chatId: a.chatId, projectId: p.id, text: 'What did I ask first?' });
  await settle();
  const goal = k.tasks.get(b.taskId).options.goal;
  assert.equal(goal, 'Conversation so far (most recent last):\nUser: Hi, what is this?\nClaude: Hello! It is a demo.\n\nThe user now says:\nWhat did I ask first?');
  assert.match(inputs[1], /User: Hi, what is this\?/);
  assert.deepEqual(k.chat.get(a.chatId).messages.filter((m) => m.role === 'assistant').map((m) => m.text), ['Hello! It is a demo.', 'You asked what it is.']);
  done();
});

test('long history drops the oldest turns; bad input, other projects and failures are handled', async () => {
  const { k, p, settle, done } = setup([reply({ action: 'answer', text: 'ok' }), async () => { throw new Error('network down'); }]);
  const first = k.chat.send({ projectId: p.id, text: 'first' });
  await settle();
  const big = 'x'.repeat(7000);
  for (const text of [big, big]) k.db.prepare("INSERT INTO chat_messages (chat_id, role, text, at) VALUES (?, 'user', ?, 1)").run(first.chatId, text);
  const goal = k.chat.goalFor(first.chatId, 'now');
  assert.ok(goal.includes('(earlier turns omitted)') && !goal.includes('User: first') && goal.length < MAX_HISTORY + 200);
  assert.throws(() => k.chat.send({ projectId: p.id, text: '   ' }), /Type a message/);
  assert.throws(() => k.chat.send({ projectId: p.id, text: 'y'.repeat(8001) }), /up to 8000/);
  const other = k.addProject(fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-chat-o-')));
  assert.throws(() => k.chat.send({ chatId: first.chatId, projectId: other.id, text: 'hi' }), /another project/);
  const failed = k.chat.send({ chatId: first.chatId, projectId: p.id, text: 'second' });
  await settle();
  assert.equal(k.tasks.get(failed.taskId).status, 'failed');
  assert.match(k.chat.get(first.chatId).messages.at(-1).text, /^Claude could not finish: network down/);
  assert.equal(k.chat.list(p.id).length, 1);
  k.chat.remove(first.chatId);
  assert.deepEqual(k.chat.list(p.id), []);
  assert.equal(k.db.prepare('SELECT COUNT(*) AS n FROM chat_messages').get().n, 0);
  fs.rmSync(other.path, { recursive: true, force: true });
  done();
});

test('a write waiting for approval says so once, and the decision is noted when it comes', async () => {
  const { k, p, settle, done } = setup([
    reply({ action: 'tool', tool: 'fs_write', input: { path: 'NOTES.md', content: 'hello' } }),
    reply({ action: 'answer', text: 'I wrote the notes, pending your approval.' }),
  ]);
  const { chatId, taskId } = k.chat.send({ projectId: p.id, text: 'Write notes' });
  await settle();
  assert.equal(k.tasks.get(taskId).status, 'waiting_approval');
  const approval = k.broker.listApprovals().find((a) => a.task_id === taskId);
  await k.broker.decideApproval(approval.id, true);
  await settle();
  const roles = k.chat.get(chatId).messages.map((m) => m.role);
  assert.equal(roles.filter((r) => r === 'assistant').length, 1, 'one reply per turn');
  const notes = k.chat.get(chatId).messages.filter((m) => m.role === 'notice').map((m) => m.text);
  assert.match(notes[0], /waiting for your approval in the Approvals tab: #\d+/);
  assert.match(notes[1], /Approvals decided: #\d+ approved/);
  assert.ok(k.chat.get(chatId).messages.some((m) => m.text === 'Writing NOTES.md (5 characters)'));
  done();
});

test('the reply streams into the chat word by word, then becomes the one stored reply', async () => {
  const words = ['{"action":"answer","text":"', 'It ', 'is ', 'a ', 'demo.', '"}'];
  const during = [];
  const { k, p, events, settle, done } = setup([
    async (o) => {
      await new Promise((r) => setImmediate(r)); // a real Claude Code answers after send() has returned
      let t = '';
      for (const w of words) { t += w; o.onText(t); during.push(k.chat.get(k.chat.list()[0].id).liveTask?.partial ?? null); }
      return reply({ action: 'answer', text: 'It is a demo.' });
    },
  ]);
  const { chatId: chat } = k.chat.send({ projectId: p.id, text: 'What is this?' });
  await settle();
  assert.deepEqual(events.filter((e) => e.type === 'task.delta').map((e) => e.data.text), ['It ', 'It is ', 'It is a ', 'It is a demo.']);
  assert.deepEqual(during, [null, 'It ', 'It is ', 'It is a ', 'It is a demo.', 'It is a demo.']);
  const { messages, liveTask } = k.chat.get(chat);
  assert.equal(liveTask, null);
  assert.deepEqual(messages.filter((m) => m.role === 'assistant').map((m) => m.text), ['It is a demo.'], 'streamed text is not stored twice');
  assert.equal(k.chat.partial.size, 0, 'the partial reply is dropped once the turn ends');
  assert.equal(k.db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'task.delta'").get().n, 0, 'deltas are broadcast, not stored');
  done();
});

test('a tool decision never streams into the chat', async () => {
  const { k, p, events, settle, done } = setup([
    (o) => { o.onText('{"action":"tool","tool":"fs_read","input":{"path":"README.md"}}'); return reply({ action: 'tool', tool: 'fs_read', input: { path: 'README.md' } }); },
    reply({ action: 'answer', text: 'Done.' }),
  ]);
  k.chat.send({ projectId: p.id, text: 'Read it' });
  await settle();
  assert.equal(events.filter((e) => e.type === 'task.delta').length, 0);
  assert.ok(!JSON.stringify(events).includes(SECRET));
  done();
});
