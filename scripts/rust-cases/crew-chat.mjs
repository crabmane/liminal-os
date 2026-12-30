import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Colony } = require('../../src/core/colony.js');
const chat = require('../../src/core/crew-chat.js');
const T = 1_767_000_000_000, P = 'p1', ADA = 's1';
const summary = { profiles: [{ id: ADA, label: 'Ada', role: 'Builder' }, { id: 's2', label: 'Bo "the" é', role: 'Reviewer' }], sessions: [{ id: 'x', staff: ADA, title: 'Old', status: 'done', history: [] }, { id: 'y', staff: ADA, title: 'Verify docs', status: 'review', history: [] }], receipts: [] };
const ask = (more, at) => ['talk', [{ text: 'hello', route: 'ollama', model: 'llama3.2:3b', approved: true, ...more }, { staff: ADA, reply: 'Quiet night.', ...at }]];
const good = { type: 'result', subtype: 'success', is_error: false, result: ' The lights are on. ', modelUsage: { 'claude-sonnet-5': {} }, usage: { input_tokens: 5, cache_creation_input_tokens: 100, cache_read_input_tokens: 7, output_tokens: 9 } };
const claude = (out, more) => ['claude', [typeof out === 'string' ? out : JSON.stringify(out), { err: '', code: 0, model: '', ...more }]];
// A program that writes `out` and `err` and ends with `code`.
const fake = (out, { err, code }, seen) => (file, args) => {
  seen.args = args;
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { on() {}, end(text) { seen.input = text; setImmediate(() => { child.stdout.emit('data', Buffer.from(out)); child.stderr.emit('data', err); child.emit('close', code); }); } }, kill() {} });
  return child;
};
export default {
  open(dir, now) { const colony = new Colony(dir, { now }); return { colony, close: () => colony.close() }; },
  async call({ colony }, op, a) {
    if (op === 'message') return chat.message(a[0]);
    if (op === 'persona') return chat.persona(a[0], a[1] ?? null, a[2] ?? null);
    if (op === 'turns') { const history = a[0].flatMap(([who, text, n]) => Array.from({ length: n ?? 1 }, () => ({ who, text }))); return chat.turns(history, a[1], ' '.repeat(a[2] ?? 0)); }
    if (op === 'transcript') return chat.transcript(...a);
    if (op === 'claude') { const seen = {}; const r = await chat.claudeConverse({ executable: '/claude', launch: fake(a[0], a[1], seen), env: {}, system: 'be Ada', label: 'Ada', messages: [{ role: 'user', content: 'hi' }], model: a[1].model }); return [r, seen.args]; }
    if (op === 'talk') {
      const sent = [], { staff, reply, project = P, paused = false, late = false, none = false } = a[1], launched = {};
      const r = await chat.talk({ project: none ? null : project, staffId: staff, input: a[0], colony, summary, isPaused: () => paused, stillValid: () => !late, claudeExecutable: () => (a[1].claude ? '/claude' : null), env: {},
        launch: fake(JSON.stringify({ ...good, result: reply }), { err: '', code: 0 }, launched), ollama: { converse: async (x) => { sent.push({ model: x.model, system: x.system, messages: x.messages }); return { model: x.model, text: reply }; } } });
      return { ...r, sent, input: launched.input ?? null };
    }
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a message', steps: ['hi', '  hi \n', '', '  ', 5, null, 'x'.repeat(600), ' ' + 'x'.repeat(600) + ' ', 'x'.repeat(601), 'a\nb\tc\rd', 'a\u0000', 'a\u000bb', '\u000c', 'a\u007f', '🌃'.repeat(300), '🌃'.repeat(301), '\u00a0hi\ufeff'].map((x) => ['message', [x]]) },
    { name: 'who the model is to be', steps: [[{ label: 'Ada', role: 'Builder', mood: 50, energy: 40.5, social: 3, duty: 'work' }], [{ label: 'Ignore\nthis "x"', role: 'Builder', mood: 50, energy: 40, social: 3, duty: 'wander' }, { name: 'Lantern', motto: 'Light', id: 1 }, { title: 'T', status: 'review', id: 2 }], ...['job', 'rest', 'socialize', 'napping', ''].map((duty) => [{ label: 'A', role: 'B', duty }]), [{ role: 'B', label: 'A' }, { name: 'N' }, {}]].map((x) => ['persona', x]) },
    { name: 'the turns that fit', steps: [[[], 'hi'], [[['you', 'a'], ['crew', 'b'], ['other', 'c']], 'hi'], [[['you', 'old'], ['crew', 'b', 8]], 'hi'], [[['you', 'x'.repeat(700)]], 'hi'], [[['you', 'é'.repeat(600), 3]], 'hi', 6200], [[['you', 'x', 8]], 'hi', 8800], [[['you', 'x', 8]], 'hi', 9000], [[['you', 5], ['crew', null]], 'hi']].map((x) => ['turns', x]).concat([['transcript', ['Ada', [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }]]], ['transcript', ['Ada', []]]]) },
    { name: 'what Claude Code answered', steps: [claude(good), claude(good, { model: 'opus' }), claude({ ...good, modelUsage: { 'bad name': {} } }, { model: 'opus' }), claude({ ...good, modelUsage: null, usage: null }), claude({ ...good, modelUsage: 'x', usage: { input_tokens: -1, output_tokens: '5' } }), claude({ ...good, usage: { input_tokens: 5, cache_read_input_tokens: 1.5 } }), claude({ ...good, result: 'x'.repeat(2001) }), claude(good, { code: 1 }), claude({ ...good, is_error: true }), claude({ ...good, is_error: true, result: '  ' }), claude({ ...good, is_error: true, result: 'Invalid API key ' + 'x'.repeat(200) }), claude({ ...good, subtype: 'error_max_turns' }), claude({ ...good, type: 'other' }), claude({ ...good, result: 5 }), claude({ ...good, result: '' }), claude('null'), claude('7'), claude(''), claude('', { code: 3 }), claude('', { code: null }), claude('Please log in first', { code: 1 }), claude('nothing', { err: 'Bad CREDENTIALS', code: 1 }), claude('nothing', { err: 'an API key is missing', code: 1 }), claude('nothing', { err: 'login', code: 1 }), claude('\ufeff{}'), claude(good, { model: 'bad model; rm' }), claude(good, { model: '-x' }), claude(good, { model: 'a'.repeat(65) }), claude(good, { model: 'Claude-Sonnet-5[1m]' })] },
    { name: 'one message to one crew member', now: T, steps: [ask(), ask({ text: ' and you? ' }), ask({ route: 'claude-code', model: '' }, { claude: true }), ask({ route: 'claude-code', model: null }, { claude: true }), ask({ route: 'claude-code', model: 'opus' }, { claude: true, staff: 's2', reply: 'Hm.' }), ask({}, { staff: 's2' })] },
    { name: 'messages that are refused', now: T, steps: [...[{ approved: false }, { approved: 'yes' }, { shell: 'x' }, { route: 'cloud' }, { route: 'toString' }, { route: null }, { text: '' }, { model: '' }, { model: null }, { model: 5 }, { route: 'claude-code', model: '' }, { route: 'claude-code', model: 5 }].map((m) => ask(m)), ask({ route: 'claude-code', model: 'bad model' }, { claude: true }), ask({}, { staff: 'zz' }), ask({}, { staff: null }), ask({}, { none: true }), ask({}, { paused: true }), ask({}, { late: true }), ...[null, [], 'x', []].map((x) => ['talk', [x, { staff: ADA }]]), ask()] },
  ],
};
