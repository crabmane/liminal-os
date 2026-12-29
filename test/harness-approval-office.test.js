'use strict';
// Enterprise District, phase 4b: the Approval Office. One queue of what waits for the owner, read
// from the records that already exist. The model here is a stand-in function handed to the real
// runner (a test fixture, not inference).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const providers = require('../src/harness/providers');
const { Harness } = require('../src/harness');
const { Runner } = require('../src/harness/runner');
const { ApprovalOffice } = require('../src/harness/approval-office');
const { main } = require('../src/harness/cli');
const { removeLater } = require('./tempdir');

const reply = (over = {}) => ({ text: 'ok', toolCalls: [], model: 'm', usage: { input: 10, output: 5, estimated: false }, ...over });
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };

test('the office lists every call and workflow step that waits, with who asks and under what, and deciding still goes through the harness', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-office-'));
  removeLater(dir);
  const h = new Harness(dir);
  // Each task's first answer asks for a write; its second is the final report.
  const seen = new Map();
  const r = new Runner(h, { chat: async (config, request) => {
    if (config.kind === 'scripted') return providers.chat(config, request);
    const goal = request.messages.find((m) => m.role === 'user').content, n = (seen.get(goal) ?? 0) + 1;
    seen.set(goal, n);
    return n === 1 ? reply({ toolCalls: [{ id: 'c' + seen.size, name: 'write_file', arguments: { path: goal.split(' ')[1], content: 'Low tide at six.' } }] }) : reply({ text: 'Done.' });
  } });
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  r.start();
  const project = h.createProject({ name: 'Garden' });
  const model = providers.validate({ kind: 'ollama', model: 'qwen3:8b' });
  const ada = h.createAgent({ name: 'Ada', provider: model }), bo = h.createAgent({ name: 'Bo', provider: model });
  assert.deepEqual(h.office.view(), { items: [], calls: 0, steps: 0, requests: 0, history: [], proposals: [], clients: [] });
  assert.deepEqual(Object.getOwnPropertyNames(ApprovalOffice.prototype).sort(), ['constructor', 'history', 'length', 'queue', 'view', 'whole'], 'the office reads; it has no way to decide');

  // One write asked by a plain task, one by a step of a plan.
  const plain = h.createTask({ projectId: project.id, agentId: ada.id, title: 'Field note', goal: 'Write notes.md with the tide.' });
  await until(() => h.office.queue().calls === 1);
  let plan = h.planning.create({ projectId: project.id, title: 'Tide tables', objective: 'Publish the tide table.' });
  plan = h.planning.addStep(plan.id, { title: 'Table', goal: 'Write table.md with the tide.', agentId: bo.id }, plan.revision);
  plan = h.planning.start(plan.id, plan.revision);
  await until(() => h.office.queue().calls === 2);
  const q = h.office.queue();
  assert.deepEqual(q.items.map((x) => [x.kind, x.agentName, x.tool, x.risk, x.level, x.taskTitle, x.projectName, x.plan && [x.plan.title, x.plan.seq]]),
    [['call', 'Ada', 'write_file', 'write', 5, 'Field note', 'Garden', null], ['call', 'Bo', 'write_file', 'write', 5, 'Table', 'Garden', ['Tide tables', 1]]], 'longest wait first, each with its task and its plan step');
  assert.match(q.items[0].summary, /notes\.md/);
  assert.ok(q.items.every((x) => Number.isSafeInteger(x.waitingMs) && x.waitingMs >= 0));
  assert.deepEqual(q.items.map((x) => x.id), h.approvals().map((a) => a.id), 'the same approvals the harness holds, no more');

  // A workflow step that waits on a person is in the same queue.
  const wf = h.automation.fromTemplate({ templateId: 'research-reviewed-intake-v1', name: 'Intake', projectId: project.id, agentId: h.createAgent({ name: 'Scout', provider: { kind: 'scripted', script: [{ say: 'Notes.' }] } }).id });
  h.automation.start(wf.id, { input: 'tide tables for March' });
  await until(() => h.office.queue().steps === 1);
  const step = h.office.queue().items.find((x) => x.kind === 'step');
  assert.deepEqual([step.workflow, typeof step.title, typeof step.summary, step.id], ['Intake', 'string', 'string', `${step.runId}:${step.stepId}`]);

  // Decisions go through the harness, bound to the one call; the office then shows what happened.
  h.decide(q.items[0].id, 'approved');
  h.decide(q.items[1].id, 'denied');
  await until(() => h.task(plain.id).status === 'done');
  assert.equal(fs.readFileSync(path.join(h.project(project.id).workspace, 'notes.md'), 'utf8'), 'Low tide at six.');
  assert.equal(fs.existsSync(path.join(h.project(project.id).workspace, 'table.md')), false, 'the denied write did not happen');
  await until(() => h.office.queue().calls === 0);
  assert.deepEqual(h.office.history().map((d) => [d.agentName, d.status, d.tool, d.taskTitle]).sort(), [['Ada', 'used', 'write_file', 'Field note'], ['Bo', 'denied', 'write_file', 'Table']]);
  h.automation.decide(step.runId, step.stepId, 'denied');
  assert.equal(h.office.queue().steps, 0);
  assert.throws(() => h.decide(q.items[0].id, 'approved'), /already/, 'an approval cannot be used twice from anywhere');
});

test('the command line lists what waits and what was decided', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-office-cli-'));
  removeLater(dir);
  const cli = async (...args) => { const lines = []; const code = await main([...args, '--dir', dir], (line) => lines.push(String(line))); return { code, text: lines.join('\n') }; };
  const script = path.join(dir, 'ada.json');
  fs.writeFileSync(script, JSON.stringify([{ tool: { name: 'write_file', arguments: { path: 'notes.md', content: 'Low tide at six.' } } }, { say: 'Wrote notes.md.' }]));
  assert.equal((await cli('agent', 'add', '--name', 'Ada', '--profession', 'Engineer', '--provider', 'scripted', '--script', script)).code, 0);
  assert.equal((await cli('project', 'add', '--name', 'Atlas')).code, 0);
  assert.match((await cli('approvals')).text, /Nothing is waiting for you\./);
  assert.match((await cli('approvals', 'history')).text, /Nothing has been decided yet\./);
  await cli('task', 'add', '--project', 'atlas', '--agent', 'ada', '--title', 'Field note', '--goal', 'Write notes.md');
  assert.equal((await cli('run')).code, 3);
  const r = await cli('approvals');
  const id = /^([0-9a-f-]{36}) {2}Ada \(scripted, not AI\) \(level 5\) wants to write_file · Field note/m.exec(r.text)?.[1];
  assert.ok(id, r.text);
  assert.equal((await cli('approve', id)).code, 0);
  assert.equal((await cli('run')).code, 0);
  assert.match((await cli('approvals')).text, /Nothing is waiting for you\./);
  assert.match((await cli('approvals', 'history')).text, /used\s+Ada \(scripted, not AI\) · write_file · Field note/);
  await assert.rejects(cli('approvals', 'nonsense'), /Use: approvals \[history\]/);
});

test('a file write longer than its summary says so, and the whole of it can be read before the decision', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-office-whole-'));
  removeLater(dir);
  const h = new Harness(dir), r = new Runner(h);
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  r.start();
  const project = h.createProject({ name: 'Quay' });
  const long = '<!doctype html>\n' + Array.from({ length: 60 }, (_, i) => `<p>Line ${i + 1} of the page.</p>`).join('\n') + '\n<p>The last line, far past the summary.</p>\n';
  const writer = (name, file, content) => h.createAgent({ name, provider: { kind: 'scripted', script: [{ tool: { name: 'write_file', arguments: { path: file, content } } }, { say: 'Done.' }] } });
  const ada = writer('Ada', 'site/index.html', long), bo = writer('Bo', 'note.md', 'Short.');
  h.createTask({ projectId: project.id, agentId: ada.id, title: 'Page', goal: 'Write the page.' });
  h.createTask({ projectId: project.id, agentId: bo.id, title: 'Note', goal: 'Write the note.' });
  const items = await until(() => (h.office.queue().items.length === 2 ? h.office.queue().items : null));
  const page = items.find((x) => x.agentName === 'Ada'), note = items.find((x) => x.agentName === 'Bo');
  assert.ok(long.length > 600);
  assert.deepEqual([page.more, note.more], [true, false]);
  assert.match(page.summary, new RegExp(`\\n\\[These are the first 600 of ${long.length} characters\\. Read the whole file before you approve`));
  assert.equal(page.summary.includes('The last line, far past the summary.'), false);
  assert.equal(note.summary, 'Write 6 bytes to note.md:\nShort.', 'a write that fits is shown whole, with nothing added');
  assert.deepEqual(h.office.whole(page.id), { id: page.id, status: 'pending', path: 'site/index.html', content: long, characters: long.length, bytes: Buffer.byteLength(long) });
  assert.throws(() => h.office.whole('nope'), /Unknown approval/);
  assert.throws(() => h.office.whole(undefined), /Unknown approval/);
  // Reading decided nothing.
  assert.equal(h.approvals().length, 2);
  assert.equal(fs.existsSync(path.join(project.workspace, 'site', 'index.html')), false);
  const lines = [];
  h.close();
  assert.equal(await main(['approvals', 'show', page.id, '--dir', dir], (l) => lines.push(String(l))), 0);
  assert.match(lines[0], new RegExp(`^Waiting: write ${Buffer.byteLength(long)} bytes \\(${long.length} characters\\) to site/index\\.html\\.`));
  assert.deepEqual(lines.slice(1).map((l) => l.slice(4)), long.split('\n'), 'every line of the file, in order');
  await assert.rejects(main(['approvals', 'show', '--dir', dir], () => {}), /Use: approvals show <id>/);
  // The list names who asks and for what, and the help says that it shows nothing of the file.
  const listed = [], help = [];
  await main(['approvals', '--dir', dir], (l) => listed.push(String(l)));
  assert.equal(listed.join('\n').includes('Line 1 of the page'), false);
  await main(['help'], (l) => help.push(String(l)));
  assert.match(help.join('\n'), /approvals \[history\] +everything that waits for you, longest wait first: who asks, with which tool and for\n +which task, and nothing of the file itself/);
  assert.match(help.join('\n'), /approvals show <id> +the whole file a waiting write would write: read it before you approve/);
});

test('the command line prints a waiting file so that a terminal obeys nothing in it', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-office-visible-'));
  removeLater(dir);
  const h = new Harness(dir), r = new Runner(h);
  t.after(() => { try { r.close(); } catch {} try { h.close(); } catch {} });
  r.start();
  const project = h.createProject({ name: 'Quay' });
  // A line that wipes itself and is drawn over, a line end the Windows way, a lone carriage return,
  // a mark that turns the text round, and a file name that reads backwards.
  const content = '<p>One.</p>\n<script src="https://elsewhere.example/x.js"></script>\u001b[2K\r  | <p>Find us on the quay.</p>\nA line that ends the Windows way.\r\nRead me backwards\u202e. \u{1F642}\n';
  const file = 'site/\u202elmth.xedni';
  const ada = h.createAgent({ name: 'Ada', provider: { kind: 'scripted', script: [{ tool: { name: 'write_file', arguments: { path: file, content } } }, { say: 'Done.' }] } });
  h.createTask({ projectId: project.id, agentId: ada.id, title: 'Page', goal: 'Write the page.' });
  const item = await until(() => h.office.queue().items[0]);
  const whole = h.office.whole(item.id);
  assert.deepEqual([whole.content, whole.path, whole.characters], [content, file, Array.from(content).length], 'the record itself is the file as it would be written, counted in whole characters');
  r.close();
  h.close();
  const RAW = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const lines = [];
  assert.equal(await main(['approvals', 'show', item.id, '--dir', dir], (l) => lines.push(String(l))), 0);
  assert.deepEqual(lines.filter((l) => RAW.test(l)), [], 'no line holds a character a terminal would obey');
  assert.ok(lines[0].endsWith(`(${Array.from(content).length} characters) to site/\\u{202e}lmth.xedni. The whole file, each line under a mark:`), lines[0]);
  assert.deepEqual(lines.slice(1, -1), ['  | <p>One.</p>', '  | <script src="https://elsewhere.example/x.js"></script>\\u{1b}[2K\\u{d}  | <p>Find us on the quay.</p>',
    '  | A line that ends the Windows way.', '  | Read me backwards\\u{202e}. \u{1F642}', '  | '], 'the script line is there to be read, with the codes that would have hidden it');
  assert.match(lines.at(-1), /^4 control character\(s\) in it are printed as \\u\{\.\.\.\} codes, so that the terminal does not obey them\. The file would be written with them as they are\.$/);
  // The other places the command line prints what an agent wrote hold none either.
  for (const args of [['approvals'], ['status'], ['events'], ['run'], ['deny', item.id]]) {
    const seen = [];
    // "run" ends with code 3 when something waits for the owner.
    assert.equal(await main([...args, '--dir', dir], (l) => seen.push(String(l))), args[0] === 'run' ? 3 : 0, args.join(' '));
    assert.deepEqual(seen.filter((l) => RAW.test(l)), [], args.join(' '));
    if (args[0] !== 'approvals') assert.ok(seen.join('\n').includes('\\u{202e}lmth.xedni'), `${args[0]} names the file, with its mark shown as a code`);
  }
});

test('the first 600 characters of a file write are whole characters, counted the way a reader counts them', () => {
  const tools = require('../src/harness/tools');
  const face = '\u{1F642}';
  const fits = 'a' + face.repeat(300) + 'page text';
  assert.equal(tools.summary('write_file', { path: 'a.html', content: fits }), `Write ${Buffer.byteLength(fits)} bytes to a.html:\n${fits}`, '310 characters are shown whole, though they are 610 units long');
  const long = 'a' + face.repeat(700);
  const cut = tools.summary('write_file', { path: 'a.html', content: long });
  assert.ok(cut.includes('a.html:\na' + face.repeat(599) + '\n[These are the first 600 of 701 characters. Read the whole file before you approve'), cut.slice(-200));
  assert.equal(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(cut), false, 'no half of a character is left at the cut');
  // The edge: 600 characters get no note, 601 get it.
  assert.equal(tools.summary('write_file', { path: 'a.html', content: face.repeat(600) }).includes('[These are the first'), false);
  assert.equal(tools.summary('write_file', { path: 'a.html', content: face.repeat(601) }).includes('[These are the first 600 of 601 characters.'), true);
});
