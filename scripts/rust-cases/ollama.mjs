// The models of Ollama on this computer, the weather's one request, and a message to the crew through both halves.
// 'http' and its kind go over HTTP to a stand-in on this computer; 'said' hands the answers over directly.
import http from 'node:http';
import { createRequire } from 'node:module';
import { StandIn, http as answer } from './lib/stand-in.mjs';
const require = createRequire(import.meta.url), file = require.resolve('../../src/core/ollama.js');
const chat = require('../../src/core/crew-chat.js'), netLog = require('../../src/core/net-log.js'), { Colony } = require('../../src/core/colony.js'), { weatherStation } = require('../../src/core/weather.js');
// The original names one fixed port, so what it opens there goes to the stand-in.
let port = 0;
const real = http.request, had = require.cache[file];
http.request = (o, cb) => real({ ...o, port }, cb);
delete require.cache[file];
const { Ollama } = require(file);
http.request = real;
if (had) require.cache[file] = had; else delete require.cache[file];

const T = 1_767_000_000_000, S = T / 1000, GB = 1073741824, D = 'a'.repeat(64), M = 'tide:1b';
const tag = (name, more) => ({ name, model: name, size: GB, digest: D, details: { format: 'gguf', parameter_size: '1.2B', quantization_level: 'Q4_K_M' }, ...more }), tags = (...l) => ({ models: l.length ? l : [tag(M)] });
const info = { 'general.architecture': 'llama', 'llama.block_count': 32, 'llama.context_length': 8192, 'llama.embedding_length': 4096, 'llama.attention.head_count': 32, 'llama.attention.head_count_kv': 8 };
const reply = (content, more, m) => ({ done: true, model: M, message: { role: 'assistant', content, ...m }, prompt_eval_count: 12, eval_count: 3, ...more }), timed = (more) => ({ done: true, model: M, eval_count: 64, eval_duration: 2_000_000_000, load_duration: 1_260_000_000, ...more });
const guides = [{ path: 'docs/start.md', heading: 'Start' }, { path: 'docs/help.md', heading: 'Help' }], pick = { model: M, missing: 'docs/old.md', guides }, hi = [{ role: 'user', content: 'hi' }], talk = { model: M, system: 'be Ada', messages: hi };
const said = (f, input, replies) => ['said', [f, input, replies ?? {}]], wire = (f, input, answers, how) => ['http', [f, input, answers, how ?? {}]], ok = (v, h) => answer(200, v, h);
// { times, of } stands for a list that holds the same thing so often.
const times = (n, of) => ({ times: n, of }), grow = (v) => (Array.isArray(v) ? v.map(grow) : v && typeof v === 'object' ? ('times' in v ? Array(v.times).fill(v.of) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, grow(x)]))) : v);
const names = ['a:b', 'hf.co/owner/model:Q4', 'a/b/c/d:x', 'a', ':x', 'a:', '-a:b', 'a:-b', 'a..b:c', 'a/../b:c', 'x-cloud:1b', 'gpt:120b-cloud', 'Remote/x:1', 'cloudy:1b', 'x'.repeat(97) + ':1', 'x'.repeat(96) + ':1', 'a:' + 'b'.repeat(52), 'a:' + 'b'.repeat(51), 'a b:c'];
const summary = { profiles: [{ id: 's1', label: 'Ada', role: 'Builder' }], sessions: [], receipts: [] };
const sky = (over) => ({ current: { time: S, weather_code: 61, is_day: 1, temperature_2m: 12.5, cloud_cover: 80, wind_speed_10m: 14, wind_direction_10m: 270, precipitation: 0.4, ...over } });
async function heard(w, answers, how, act) {
  const log = [], ctl = new AbortController();
  w.answers = JSON.parse(JSON.stringify(answers)); w.asked = [];
  port = how.dead ? Number(w.dead.split(':')[1]) : Number(w.here.split(':')[1]);
  if (how.stopped) ctl.abort();
  if (how.stopAfter) setTimeout(() => ctl.abort(), how.stopAfter);
  netLog.to((e) => log.push([e.why, e.by, e.result]));
  let got;
  try { got = await act(ctl.signal); } catch (e) { got = { error: e.message }; }
  netLog.to(null);
  // A connection whose answer broke off or could not be read is told as failed here, and as begun by the native edition.
  return { got, asked: w.asked, log: how.begun ? null : log };
}
const run = (o, f, input, signal) => (f === 'models' || f === 'catalog' || f === 'loaded' ? o[f](signal) : o[f]({ ...input, signal }));
export default {
  async open(dir, now) { const w = await new StandIn().listen(), colony = new Colony(dir, { now }); return { w, colony, dir, now, close() { w.close(); colony.close(); } }; },
  async call({ w, colony, dir, now }, op, a) {
    a = grow(a);
    if (op === 'said') { // one model is installed unless the case says otherwise
      const sent = [], o = new Ollama(async (route, payload) => { sent.push([route, payload ?? null]); const r = { tags: tags(), ...a[2] }[route]; if (r?.error) throw Error(r.error); return r; });
      let got; try { got = await run(o, a[0], a[1]); } catch (e) { got = { error: e.message }; }
      return { got, sent };
    }
    if (op === 'http') return heard(w, a[2], a[3], (signal) => run(new Ollama(), a[0], a[1], signal));
    if (op === 'huge') { const r = await heard(w, [ok(tags()), ok('{"a":"' + 'x'.repeat(a[1] - 8) + '"}')], {}, (signal) => (a[0] === 'show' ? new Ollama().catalog(signal) : new Ollama().converse({ ...talk, signal }))); return r.got; }
    if (op === 'crew') return heard(w, a[1], a[2] ?? {}, (signal) => chat.talk({ project: 'p1', staffId: 's1', input: a[0], colony, summary, isPaused: () => false, ollama: new Ollama(), claudeExecutable: () => null, signal }));
    if (op === 'forecast') return heard(w, [a[0]], {}, async () => {
      const at = weatherStation(dir, { now, confirm: async () => true, request: (url, o) => fetch((a[1] ? 'http://' + w.dead : 'http://' + w.here) + url.pathname + url.search, o) });
      await at.enable(1.26, 2);
      while (at.view().pending) await new Promise((r) => setTimeout(r, 5));
      const v = at.view(); at.disable(); return v;
    });
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'which models count', steps: [said('models'), said('models', null, { tags: tags(...names.map((n) => tag(n))) }), said('models', null, { tags: tags(tag('a:1', { model: 'b:1' }), tag('b:1', { digest: 'x' }), tag('c:1', { digest: 'A'.repeat(64) }), tag('d:1', { details: { format: 'safetensors' } }), tag('e:1', { details: null }), tag('f:1', { remote_host: 'https://x' }), tag('g:1', { remote_model: 'x' }), tag('h:1', { remote_host: '', remote_model: null }), null, 5) }),
      ...[null, {}, { models: 5 }, { models: [] }, { models: times(1025, null) }, { error: 'No.' }].map((t) => said('models', null, { tags: t }))] },
    { name: 'how they are built and what is loaded', steps: [said('catalog', null, { show: { model_info: info, capabilities: ['completion', 'tools'] } }), said('catalog', null, { show: { capabilities: ['embedding'] } }), said('catalog', null, { show: { error: 'No.' } }), said('catalog', null, { show: null, tags: tags(tag('a:1', { size: 'big', details: { format: 'gguf', parameter_size: 'x y', quantization_level: 5 } }), tag('b:1', { size: 0 })) }), said('catalog', null, { tags: null }), said('catalog', null, { tags: { models: times(30, tag(M)) } }),
      ...[{ models: [{ name: M, size: 100, size_vram: 80, context_length: 4096 }, { name: 'b:1', size: 100, size_vram: 200 }, { name: 'c:1', size: 100, size_vram: -1, context_length: 0 }, { name: 'd:1', size: 100, size_vram: 0 }, { name: 'e:1' }, { name: 'x-cloud:1', size: 1 }, null] }, { models: times(30, { name: M, size: 5 }) }, {}, null].map((ps) => said('loaded', null, { ps }))] },
    { name: 'how fast one is', steps: [...[{}, { load_duration: null }, { eval_duration: 3_333_333_333, eval_count: 7 }, { done: false }, { model: 'x:1' }, { eval_count: 0 }, { eval_duration: 1.5 }, { eval_count: null }].map((m) => said('speed', { model: M }, { chat: timed(m) })), said('speed', { model: 'x-cloud:1' }), said('speed', { model: 'other:1' }), said('speed', { model: M }, { chat: { error: 'No.' } })] },
    { name: 'the guide it picks', steps: [...['{"target":"docs/start.md"}', '{"target":null}', ' {"target":"docs/help.md"} ', '{"target":"docs/x.md"}', '{"target":5}', '{}', '{"target":null,"x":1}', '[]', '"x"', 'null', '5', 'no', '', '{"target":"' + 'x'.repeat(501) + '"}', '{"target":"' + 'x'.repeat(502) + '"}'].map((t) => said('propose', pick, { chat: reply(t) })), ...[[{ prompt_eval_count: -1, eval_count: 'x' }], [{ done: false }], [{ model: 'x:1' }], [{}, { role: 'user' }], [{}, { tool_calls: [{}] }], [{}, { tool_calls: [] }], [{ message: null }]].map(([m, n]) => said('propose', pick, { chat: reply('{"target":null}', m, n) })), ...[[], null, 'x', times(25, guides[0]), times(24, guides[0])].map((g) => said('propose', { ...pick, guides: g }, { chat: reply('{"target":null}') })), said('propose', { ...pick, model: 'x' }), said('propose', { ...pick, model: 'x:1' })] },
    { name: 'what a crew member says', steps: [...[' Quiet night. ', '', ' \n', 'x'.repeat(4000), 'x'.repeat(4001), 'x'.repeat(1999) + '🌃'].slice(0, 5).map((t) => said('converse', talk, { chat: reply(t) })), said('converse', talk, { chat: reply(5) }), said('converse', talk, { chat: null }), said('converse', talk, { chat: reply('x', { done: 1 }) }), ...[[], [{ role: 'system', content: 'x' }], [{ role: 'user', content: 5 }], [null], times(18, hi[0]), [...Array(16).fill({ ...hi[0], more: 1 }), { role: 'assistant', content: 'x' }]].map((messages) => said('converse', { ...talk, messages }, { chat: reply('x') })), said('converse', { ...talk, model: 'x' })] },
    { name: 'over HTTP', steps: [wire('models', null, [ok(tags())]), wire('loaded', null, [ok({ models: [{ name: M, size: 5 }] })]), wire('catalog', null, [ok(tags()), ok({ model_info: info })]), wire('catalog', null, [ok(tags()), answer(404, {})]), wire('speed', { model: M }, [ok(tags()), ok(timed())]), wire('converse', talk, [ok(tags()), ok(reply('Hm é.'))]), wire('propose', pick, [ok(tags()), ok(reply('{"target":null}'))]),
      ...[204, 201, 302, 404, 500].map((n) => wire('models', null, [answer(n, n === 204 ? '' : tags(), n === 302 ? { location: 'http://127.0.0.1:9/' } : n === 204 ? { 'content-length': null } : {})])), wire('models', null, [ok('not json')], { begun: true }), wire('models', null, [ok('')], { begun: true }), wire('models', null, [], { dead: true }), wire('models', null, []), wire('models', null, [{ raw: 'hello\r\n\r\n' }]), wire('models', null, [{ raw: '', open: true }]), wire('models', null, [{ raw: '', open: true }], { stopAfter: 60 }), wire('models', null, [], { stopped: true }), wire('catalog', null, [ok(tags()), { raw: '', open: true }], { stopAfter: 100 }),
      wire('converse', { ...talk, system: 'x'.repeat(12000) }, [ok(tags())]), ['huge', ['chat', 196608]], ['huge', ['show', 2097152]], ['huge', ['show', 2097153]]] },
    { name: 'an answer that breaks off', steps: [wire('models', null, [{ raw: 'HTTP/1.1 200 OK\r\ncontent-length: 50\r\n\r\n{"mod' }], { begun: true }), ['huge', ['chat', 196609]]] },
    { name: 'one message to the crew', now: T, steps: [['crew', [{ text: 'hello', route: 'ollama', model: M, approved: true }, [ok(tags()), ok(reply(' Quiet night. '))]]], ['crew', [{ text: 'and you?', route: 'ollama', model: M, approved: true }, [ok(tags()), ok(reply('Well.'))]]], ['crew', [{ text: 'x', route: 'ollama', model: M, approved: true }, [], { dead: true }]], ['crew', [{ text: 'x', route: 'ollama', model: 'other:1', approved: true }, [ok(tags())]]], ['crew', [{ text: 'x', route: 'ollama', model: M, approved: true }, [ok(tags()), { raw: '', open: true }], { stopAfter: 100 }]], ['crew', [{ text: 'x', route: 'ollama', model: M }, []]], ['crew', [{ text: 'last', route: 'ollama', model: M, approved: true }, [ok(tags()), ok(reply('Yes.'))]]]] },
    { name: 'the weather asked for', now: T, steps: [ok(sky()), ok(sky({ weather_code: 4 })), ok('x'), ...[204, 302, 403, 500].map((n) => answer(n, n === 204 ? '' : sky(), n === 302 ? { location: 'http://127.0.0.1:9/' } : n === 204 ? { 'content-length': null } : {})), ok(JSON.stringify(sky()).padEnd(32768)), ok(JSON.stringify(sky()).padEnd(32769)), { raw: 'HTTP/1.1 200 OK\r\ncontent-length: 900\r\n\r\n{' }, { raw: 'no\r\n\r\n' }].map((x) => ['forecast', [x]]).concat([['forecast', [ok(sky()), true]]]) },
  ],
};
