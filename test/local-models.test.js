'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Ollama } = require('../src/core/ollama');
const { layoutOf, fitModel } = require('../src/core/model-fit');
const { graphicsCards, readSmi, smiPath, SMI_ARGS } = require('../src/core/graphics');
const { localModels } = require('../src/desktop/local-models');

const GB = 1073741824, DIGEST = 'a'.repeat(64);
// The example Ollama's own API page gives for an 8B model.
const LLAMA = { 'general.architecture': 'llama', 'llama.block_count': 32, 'llama.attention.head_count': 32,
  'llama.attention.head_count_kv': 8, 'llama.embedding_length': 4096, 'llama.context_length': 8192 };
const tag = (name, size, extra = {}) => ({ name, model: name, size, digest: DIGEST,
  details: { format: 'gguf', parameter_size: '8.0B', quantization_level: 'Q4_0' }, ...extra });
const answers = (over = {}) => ({ tags: { models: [tag('llama3:8b', 4 * GB)] }, ps: { models: [] },
  show: { model_info: LLAMA, capabilities: ['completion'] }, chat: { done: true, model: 'llama3:8b', eval_count: 64, eval_duration: 2e9, load_duration: 1.25e9 }, ...over });
function ollamaFor(replies, sent = []) {
  return new Ollama(async (route, payload, signal) => {
    sent.push([route, payload]);
    const reply = replies[route];
    if (reply instanceof Error) throw reply;
    return typeof reply === 'function' ? reply(payload, signal) : reply;
  });
}

test('the memory a model needs follows its reported layout, and is not guessed without one', () => {
  const layout = layoutOf(LLAMA);
  assert.deepEqual(layout, { bytesPerToken: 4 * 32 * 8 * 128, maxContext: 8192 });
  assert.equal(layoutOf({ ...LLAMA, 'llama.attention.head_count_kv': [8, 0, 8] }), null, 'a layered layout is not averaged');
  const { 'llama.attention.head_count_kv': _, ...older } = LLAMA;
  assert.equal(layoutOf(older).bytesPerToken, 4 * 32 * 32 * 128, 'without the count every head keeps its own');
  assert.equal(layoutOf(undefined), null);
  const model = { name: 'llama3:8b', size: 4 * GB, layout, parameters: '8.0B', quantization: 'Q4_0', canChat: true };
  const fits = fitModel(model, { totalMB: 16384, freeMB: 8192 });
  assert.equal(fits.needMB, 4096 + 512); // 4096 tokens at 128 KB each
  assert.equal(fits.verdict, 'now');
  assert.equal(fits.contextNow, 8192, 'never more than the model was built for');
  assert.equal(fitModel(model, { totalMB: 16384, freeMB: 4700 }).contextNow, 4096);
  assert.equal(fitModel(model, { totalMB: 16384, freeMB: 2000 }).verdict, 'close');
  assert.equal(fitModel(model, { totalMB: 16384, freeMB: 2000 }).contextNow, null);
  assert.equal(fitModel(model, { totalMB: 4000, freeMB: 2000 }).verdict, 'no');
  const bare = fitModel({ ...model, layout: null }, { totalMB: 16384, freeMB: 8192 });
  assert.deepEqual([bare.needMB, bare.context, bare.contextNow], [4096, null, null]);
  assert.equal(fitModel({ ...model, size: null }, { totalMB: 16384, freeMB: 8192 }).verdict, 'unknown');
});

test('measured graphics memory counts, an unmeasured card does not', () => {
  const model = { name: 'm:1', size: 4 * GB, layout: layoutOf(LLAMA) }, machine = { totalMB: 8192, freeMB: 1024 };
  const card = (totalMB, usedMB) => ({ vendor: 'AMD', totalMB, usedMB });
  assert.equal(fitModel(model, machine, [card(8192, 1024)]).verdict, 'graphics');
  assert.equal(fitModel(model, machine, [card(8192, 4096)]).verdict, 'now', 'shared between both kinds of memory');
  assert.equal(fitModel(model, machine, [card(null, null)]).verdict, 'close');
});

test('graphics cards come from their drivers, and a card without numbers is listed without numbers', async () => {
  const files = { '/sys/class/drm/card1/device/mem_info_vram_total': String(16 * GB) + '\n', '/sys/class/drm/card1/device/mem_info_vram_used': String(2 * GB) + '\n',
    '/sys/class/drm/card1/device/gpu_busy_percent': '7\n' };
  const fs = { existsSync: () => false, readdirSync: () => ['card0', 'card1', 'card1-DP-1', 'renderD128'],
    readFileSync: (p) => { if (p in files) return files[p]; throw Error('ENOENT'); } };
  const linux = await graphicsCards({ fs, platform: 'linux', env: {}, execFile: () => assert.fail('nothing is run without the driver’s program'),
    gpuInfo: async () => ({ gpuDevice: [{ vendorId: 0x1002 }, { vendorId: 0x8086 }, { vendorId: 0xffff }] }) });
  assert.deepEqual(linux, [{ vendor: 'AMD', name: null, totalMB: 16384, usedMB: 2048, busy: 7 },
    { vendor: 'Intel', name: null, totalMB: null, usedMB: null, busy: null }]);
  const seen = [];
  const windows = await graphicsCards({ fs: { existsSync: () => true }, platform: 'win32', env: { SystemRoot: 'C:\\Windows', SECRET_API_KEY: 'k' }, gpuInfo: () => Promise.reject(Error('no GPU')),
    execFile: (file, args, options, done) => { seen.push([file, args, options]); done(null, 'NVIDIA GeForce RTX 4070, 12282, 1024, 3\r\nNVIDIA Old, [N/A], [N/A], [N/A]\r\n'); } });
  assert.deepEqual(windows.map(c => [c.name, c.totalMB, c.usedMB, c.busy]), [['NVIDIA GeForce RTX 4070', 12282, 1024, 3], ['NVIDIA Old', null, null, null]]);
  assert.equal(seen[0][0], 'C:\\Windows\\System32\\nvidia-smi.exe');
  assert.equal(seen[0][1], SMI_ARGS);
  assert.equal(seen[0][2].shell, false);
  assert.ok(!JSON.stringify(seen[0][2].env).includes('SECRET_API_KEY'), 'no provider key reaches the driver’s program');
  assert.equal(smiPath('win32', { SystemRoot: '\\\\share\\x' }), null, 'only a folder on a local drive');
  assert.equal(smiPath('darwin', {}), null);
  assert.deepEqual(readSmi(''), []);
});

test('the catalog keeps models whose details fail, and leaves out anything that is not a local tag', async () => {
  const o = ollamaFor(answers({ tags: { models: [tag('llama3:8b', 4 * GB), tag('odd:1b', 'big'), tag('gpt-oss:120b-cloud', 1), tag('far:1b', 5, { remote_host: 'https://example.com' })] },
    show: ({ model }) => { if (model === 'odd:1b') throw Error('no details'); return { model_info: LLAMA, capabilities: ['embedding'] }; } }));
  const list = await o.catalog();
  assert.deepEqual(list.map(m => [m.name, m.size, m.canChat, !!m.layout]), [['llama3:8b', 4 * GB, false, true], ['odd:1b', null, null, false]]);
});

test('a speed is Ollama’s own count and time, never one this app made up', async () => {
  const sent = [], o = ollamaFor(answers(), sent);
  assert.deepEqual(await o.speed({ model: 'llama3:8b' }), { model: 'llama3:8b', tokens: 64, seconds: 2, tokensPerSecond: 32, loadSeconds: 1.3 });
  assert.equal(sent.at(-1)[1].options.num_predict, 64);
  await assert.rejects(o.speed({ model: 'gpt-oss:120b-cloud' }), /Cloud routes/);
  const from = sent.length;
  await assert.rejects(o.speed({ model: 'absent:1b' }), /not installed/);
  assert.deepEqual(sent.slice(from).map(([route]) => route), ['tags'], 'only the installed list was read: nothing is run or fetched');
  await assert.rejects(ollamaFor(answers({ chat: { done: true, model: 'llama3:8b' } })).speed({ model: 'llama3:8b' }), /did not report how long/);
});

const desk = (o, over = {}) => localModels({ os: { platform: () => 'darwin', totalmem: () => 16 * GB, freemem: () => 8 * GB },
  fs: { existsSync: () => false, statfsSync: () => ({ bavail: 100, blocks: 200, bsize: GB }) }, execFile: () => assert.fail('not run'), env: {}, gpuInfo: async () => ({ gpuDevice: [] }),
  ollama: () => o, folder: () => '/data', isPaused: () => false, isBusy: () => false, now: () => 0, ...over });

test('the check reads once and says plainly when Ollama is not there', async () => {
  const good = await desk(ollamaFor(answers({ ps: { models: [{ name: 'llama3:8b', size: 5 * GB, size_vram: 4 * GB, context_length: 4096 }] } }))).actions.modelFit();
  assert.deepEqual(good.disk, { freeGB: 100, totalGB: 200 });
  assert.deepEqual(good.loaded, [{ name: 'llama3:8b', sizeMB: 5120, context: 4096, graphicsShare: 80 }]);
  assert.equal(good.models[0].verdict, 'now');
  const down = await desk(ollamaFor(answers({ tags: Error('Ollama is not running locally on port 11434.') }))).actions.modelFit();
  assert.equal(down.problem, 'Ollama is not running locally on port 11434.');
  assert.deepEqual(down.models, []);
});

test('asked for the cards only, nothing else is read', async () => {
  const sent = [];
  const out = await desk(ollamaFor(answers(), sent)).actions.modelFit('cards');
  assert.deepEqual(Object.keys(out), ['measuredAt', 'cards']);
  assert.equal(sent.length, 0, 'Ollama is not asked');
});

test('a speed check needs its own press, respects Stop All and runs one at a time', async () => {
  const sent = [], held = { models: [{ name: 'llama3:8b', size: 5 * GB, size_vram: 5 * GB }] };
  const ok = desk(ollamaFor(answers({ ps: held }), sent));
  await assert.rejects(ok.actions.modelSpeed('llama3:8b'), /own button/);
  assert.equal(sent.length, 0);
  assert.equal((await ok.actions.modelSpeed('llama3:8b', true)).graphicsShare, 100);
  await assert.rejects(desk(ollamaFor(answers()), { isPaused: () => true }).actions.modelSpeed('llama3:8b', true), /Dispatch is stopped/);
  await assert.rejects(desk(ollamaFor(answers()), { isBusy: () => true }).actions.modelSpeed('llama3:8b', true), /already working/);
  const slow = desk(ollamaFor(answers({ chat: (_p, signal) => new Promise((_r, no) => signal.addEventListener('abort', () => no(Error('The local model run was stopped.')))) })));
  const first = slow.actions.modelSpeed('llama3:8b', true);
  assert.equal(slow.running, true);
  await assert.rejects(slow.actions.modelSpeed('llama3:8b', true), /already working/);
  await new Promise(setImmediate);
  slow.stop();
  await assert.rejects(first, /stopped/);
  assert.equal(slow.running, false);
});

test('the Server Room prints measured and estimated numbers as what they are', async () => {
  const { modelLines, cardLine } = await import('../src/ui/server-panel.mjs');
  const m = fitModel({ name: 'llama3:8b', size: 4 * GB, layout: layoutOf(LLAMA), parameters: '8.0B', quantization: 'Q4_0', canChat: true }, { totalMB: 16384, freeMB: 8192 });
  assert.deepEqual(modelLines(m), ['8.0B parameters · Q4_0 · 4.0 GB on disk',
    'Fits in the memory that is free now. Estimate: 4.5 GB with 4,096 tokens of context.', 'Free memory leaves room for about 8,192 tokens of context.']);
  assert.match(modelLines(m, { sizeMB: 5120, graphicsShare: 80, context: 4096 }, { tokensPerSecond: 32, tokens: 64, loadSeconds: 1.3, graphicsShare: 80, measuredAt: 0 }).join('\n'),
    /In memory now: 5\.0 GB, 80% of it in graphics memory, 4,096 tokens of context\.\nMeasured: 32 tokens a second over 64 tokens, after 1\.3 s of loading, 80% in graphics memory/);
  assert.equal(cardLine({ vendor: 'Intel', name: null, totalMB: null }), 'Intel graphics card · its driver reports no memory figure here');
  assert.equal(cardLine({ vendor: 'AMD', name: null, totalMB: 16384, usedMB: 2048, busy: 0 }), 'AMD graphics card · 2.0 GB of 16.0 GB of graphics memory in use · 0% busy');
});

test('a task’s model that is not installed fails, and no download is asked for', async (t) => {
  const asked = [];
  const server = require('node:http').createServer((req, res) => {
    asked.push(req.method + ' ' + req.url); req.resume();
    req.on('end', () => { res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'model "absent:1b" not found, try pulling it first' })); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const providers = require('../src/harness/providers');
  const config = providers.validate({ kind: 'ollama', model: 'absent:1b', endpoint: 'http://127.0.0.1:' + server.address().port });
  await assert.rejects(providers.chat(config, { messages: [{ role: 'user', content: 'hi' }], tools: [], timeoutMs: 5000 }), /not found/);
  assert.deepEqual(asked, ['POST /api/chat'], 'the one request is the chat: no /api/pull');
});

test('the Server Room shows architecture, memory, load, the graphics card and free disk, and leaves the unknown ones unsaid', async () => {
  const { parseHTML } = require('linkedom');
  const { machineTelemetry } = require('../src/core/telemetry');
  const { serverPanel } = await import('../src/ui/server-panel.mjs');
  const { document } = parseHTML('<html><body></body></html>');
  const node = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
  const group = (...els) => { const d = node('div'); d.append(...els.filter(Boolean)); return d; };
  const os = (platform) => ({ platform: () => platform, arch: () => 'arm64', cpus: () => [1, 2, 3, 4], totalmem: () => 16 * GB, freemem: () => 6 * GB, loadavg: () => [1.5, 1, 0.5], uptime: () => 7200 });
  const shown = async (platform, card) => {
    let fit = null, out;
    const ctx = { node, row: group, box: group, text: (s) => node('p', s), say: () => {}, act: (fn) => { fit = fn(); },
      button: (label, fn) => { const b = node('button', label); b.onpress = fn; return b; },
      call: async (name) => name === 'serverRoom' ? machineTelemetry({ os: os(platform) }) :
        { measuredAt: 0, cards: [card], disk: { freeGB: 100, totalGB: 200 }, models: [], loaded: [], problem: null } };
    out = await serverPanel(ctx);
    [...out.querySelectorAll('button')].find((b) => /local models|Check again/.test(b.textContent)).onpress();
    await fit; out = await serverPanel(ctx);
    return [...out.querySelectorAll('p')].map((p) => p.textContent).join('\n');
  };
  const known = await shown('linux', { vendor: 'NVIDIA', name: 'RTX 4070', totalMB: 12288, usedMB: 3072, busy: 37 });
  assert.match(known, /linux · arm64 · 4 CPU threads/);
  assert.match(known, /Memory in use: 10240 of 16384 MB \(63%\)/);
  assert.match(known, /Load average \(1, 5, 15 min\): 1\.5, 1, 0\.5/);
  assert.match(known, /RTX 4070 · 3\.0 GB of 12\.0 GB of graphics memory in use · 37% busy/);
  assert.match(known, /100 GB free of 200 GB/);
  const unknown = await shown('win32', { vendor: 'Intel', name: null, totalMB: null, usedMB: null, busy: null });
  assert.match(unknown, /Load average: not reported on Windows\./);
  assert.match(unknown, /Intel graphics card · its driver reports no memory figure here/);
  assert.doesNotMatch(unknown, /% busy|Load average \(|null|undefined|NaN/);
});
