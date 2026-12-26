'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareAnthropic, validateAnthropic, ENDPOINT, VERSION, LIMIT } = require('../src/harness/anthropic-advisory.js');
const key = 'sk-ant-' + 'synthetic-only-' + '1234567890'; // Never a real credential.
const config = { kind: 'anthropic-advisory', model: 'claude-sonnet-5', keyEnv: 'ANTHROPIC_API_KEY' };
const messages = [{ role: 'system', content: 'Give local advisory text only.' },
  { role: 'user', content: 'Suggest a plan.' }, { role: 'assistant', content: 'A first thought.' }, { role: 'user', content: 'Refine it.' }];
const opts = { maxTokens: 128, timeoutMs: 1000 };
const env = { ANTHROPIC_API_KEY: key };
const reply = () => ({ id: 'msg_synthetic', type: 'message', role: 'assistant', model: config.model, stop_reason: 'end_turn',
  content: [{ type: 'text', text: 'Advisory only.', citations: null }], usage: { input_tokens: 20, output_tokens: 5, cache_read_input_tokens: 0 } });
const json = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });
const approval = p => ({ approved: true, fingerprint: p.fingerprint });
const plan = () => prepareAnthropic(config, messages, opts);
const run = (response, p = plan()) => p.run(approval(p), { env, fetchImpl: async () => json(response) });

test('exact review, one request, no tools/retries, fixed endpoint and wire role mapping', async () => {
  assert.equal(VERSION, '2026-10-21');
  const p = plan(); let calls = 0;
  assert(Object.isFrozen(p.review.body.messages[0]));
  assert.equal(p.review.body.model, config.model);
  assert.notEqual(p.fingerprint, prepareAnthropic(config, messages, { ...opts, maxTokens: 129 }).fingerprint);
  const identical = plan();
  assert.notEqual(identical.fingerprint, p.fingerprint);
  await assert.rejects(identical.run(approval(p), { env, fetchImpl: () => assert.fail("stale approval") }), /Approval/);
  const source = structuredClone(messages);
  const frozen = prepareAnthropic(config, source, opts);
  source[1].content = 'changed';
  assert.equal(frozen.review.body.messages[0].content, messages[1].content);
  const result = await p.run(approval(p), { env, fetchImpl: async (url, init) => {
    calls++;
    assert.equal(url, ENDPOINT);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.authorization, 'Bearer ' + key);
    assert.equal(init.headers['anthropic-version'], VERSION);
    assert.equal(init.headers['content-type'], 'application/json');
    assert.equal(init.headers['accept-encoding'], 'identity');
    assert.deepEqual(JSON.parse(init.body), { model: config.model, max_tokens: 128, messages: messages.slice(1), stream: false, system: messages[0].content });
    assert(!init.body.includes(key));
    return json(reply());
  } });
  assert.deepEqual(result, { text: 'Advisory only.', toolCalls: [], stopReason: 'end_turn', usage: {
    source: 'reported', inputTokens: 20, outputTokens: 5, cacheCreationInputTokens: null, cacheReadInputTokens: 0, requestedMaxTokens: 128 } });
  await assert.rejects(p.run(approval(p), { env, fetchImpl: async () => { calls++; } }), /Approval/);
  assert.equal(calls, 1);
});

test('reject unapproved, modified, arbitrary env, endpoint and tool requests before access', async () => {
  const p = plan();
  let reads = 0;
  const envGetter = { get ANTHROPIC_API_KEY() { reads++; return key; } };
  for (const a of [{ approved: false, fingerprint: p.fingerprint }, { approved: true, fingerprint: 'wrong' }]) {
    await assert.rejects(p.run(a, { env: envGetter, fetchImpl: () => assert.fail('no request') }), /Approval/);
  }
  assert.equal(reads, 0);
  for (const changes of [{ endpoint: 'https://example.invalid' }, { model: 'https://bad' }, { keyEnv: 'HOME' },
    { model: 'claude-sonnet-5\n' }, { keyEnv: key }, { extra: 'ignored' }]) assert.throws(() => validateAnthropic({ ...config, ...changes }));
  for (const msg of [[{ role: 'tool', content: 'x' }], [{ role: 'user', content: 'x', toolCalls: [] }],
    [{ role: 'assistant', content: 'x' }], [{ role: 'user', content: key }], [{ role: 'user', content: 'x'.repeat(LIMIT.requestBytes + 1) }]]) {
    assert.throws(() => prepareAnthropic(config, msg, opts));
  }
  await assert.rejects(p.run(approval(p), { env: {}, fetchImpl: () => assert.fail('no request') }), /unavailable/);
  await assert.rejects(p.run(approval(p), { env, fetchImpl: () => assert.fail('no retry') }), /Approval/);
});

test('ignore private thinking and enforce no tools, exact model, role, max tokens and usage typing', async () => {
  const r = reply();
  r.content.unshift({ type: 'thinking', thinking: 'private text', signature: 'not exported' },
    { type: 'redacted_thinking', data: 'private data' });
  assert.equal((await run(r)).text, 'Advisory only.');
  delete r.usage;
  const noUsage = await run(r);
  assert.equal(noUsage.usage.source, 'unknown');
  assert.equal(noUsage.usage.outputTokens, null);
  assert.equal(noUsage.usage.inputTokens, null);
  assert(!JSON.stringify(noUsage).includes('private'));
  for (const mutate of [r => r.content.push({ type: 'tool_use', input: {} }), r => r.stop_reason = 'tool_use',
    r => r.usage.server_tool_use = { web_search_requests: 1 }, r => r.container = { id: 'unexpected' }, r => r.model = 'claude-wrong', r => r.role = 'user', r => r.usage.output_tokens = 129,
    r => r.usage.input_tokens = -1, r => r.usage.input_tokens = '1',
    r => r.content = [{ type: 'unknown', text: 'x' }], r => r.content = [{ type: 'text', text: 'x'.repeat(LIMIT.textBytes + 1) }]]) {
    const bad = reply(); mutate(bad);
    await assert.rejects(run(bad), /failed/);
  }
  const partial = reply(); partial.stop_reason = 'max_tokens';
  assert.equal((await run(partial)).stopReason, 'max_tokens');
});

test('reflected key in text, split blocks, ignored fields, encoded variants and errors never escapes', async () => {
  const b = Buffer.from(key);
  const variants = [key, b.toString('base64'), b.toString('base64url'), b.toString('hex'), b.toString('hex').toUpperCase(),
    [...b].map(x => '%' + x.toString(16)).join(''), [...b].map(x => '\\u00' + x.toString(16)).join(''), [...b].map(x => '&#' + x + ';').join('')];
  for (const variant of variants) {
    const r = reply(); r.content[0].text = variant;
    await assert.rejects(run(r), err => err.message === 'Claude advisory request failed.' && !String(err).includes(variant));
  }
  const split = reply(); split.content = [{ type: 'text', text: key.slice(0, 10) }, { type: 'text', text: key.slice(10) }];
  await assert.rejects(run(split), /failed/);
  const hidden = reply(); hidden.content.unshift({ type: 'thinking', thinking: key });
  await assert.rejects(run(hidden), /failed/);
  const p = plan();
  await assert.rejects(p.run(approval(p), { env, fetchImpl: async () => { throw Error(key); } }), err => !String(err.stack).includes(key));
  const q = prepareAnthropic(config, [{ role: 'user', content: b.toString('base64') }], opts);
  await assert.rejects(q.run(approval(q), { env, fetchImpl: () => assert.fail('no egress') }), /Credentials/);
});

test('redirects, abnormal response bounds, errors, invalid JSON and UTF-8 fail closed', async () => {
  const responses = [new Response(key, { status: 401 }), new Response('{}', { status: 302, headers: { location: 'https://example.invalid' } }),
    new Response('not JSON', { headers: { 'content-type': 'application/json' } }),
    new Response(new Uint8Array([0xFF]), { headers: { 'content-type': 'application/json' } }),
    new Response('{}', { headers: { 'content-type': 'application/json', 'content-length': String(LIMIT.responseBytes + 1) } }),
    new Response('{}', { headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' } }),
    new Response(new Uint8Array(LIMIT.responseBytes + 1), { headers: { 'content-type': 'application/json' } })];
  for (const res of responses) {
    const p = plan(); let calls = 0;
    await assert.rejects(p.run(approval(p), { env, fetchImpl: async () => { calls++; return res; } }), /failed/);
    assert.equal(calls, 1);
  }
});

test('deadline bounds even stalled fetch and stream; cancellation prevents dispatch or aborts in flight', async () => {
  const short = () => prepareAnthropic(config, messages, { ...opts, timeoutMs: 15 });
  for (const transport of [() => new Promise(() => {}), () => new Response(new ReadableStream({ pull() {} }), { headers: { 'content-type': 'application/json' } })]) {
    const p = short();
    await assert.rejects(p.run(approval(p), { env, fetchImpl: transport }), /timed out/);
  }
  const ctrl = new AbortController(); ctrl.abort();
  const p = plan();
  await assert.rejects(p.run(approval(p), { env, signal: ctrl.signal, fetchImpl: () => assert.fail('no request') }), /cancelled/);
  const another = new AbortController(); const q = plan();
  let transportSignal;
  const live = q.run(approval(q), { env, signal: another.signal, fetchImpl: (_, init) => { transportSignal = init.signal; return new Promise(() => {}); } });
  another.abort();
  await assert.rejects(live, /cancelled/);
  assert.equal(transportSignal.aborted, true);
});

test('mixed-case hex and common joined encoding reflections are refused', async () => {
  const hex = Buffer.from(key).toString('hex').replace(/[a-f]/g, x => x.toUpperCase()).replace(/[A-F]/, x => x.toLowerCase());
  assert.notEqual(hex, hex.toLowerCase());
  assert.notEqual(hex, hex.toUpperCase());
  const r = reply();
  r.content = [{ type: 'text', text: hex.slice(0, 14) }, { type: 'text', text: hex.slice(14) }];
  await assert.rejects(run(r), /failed/);
});

test('empty and excessive chunks, actual length mismatch and invalid declared length fail closed', async () => {
  const bytes = Buffer.from(JSON.stringify(reply()));
  const cases = [
    { chunks: [...Array(1000).fill(new Uint8Array()), bytes], length: '1' },
    { chunks: [bytes], length: '1' },
    { chunks: [bytes], length: String(bytes.length + 1) },
    { chunks: [bytes], length: '9'.repeat(300) },
    { chunks: [...Array(4097).fill(Buffer.from(' ')), bytes], length: null },
  ];
  for (const { chunks, length } of cases) {
    let i = 0, cancelled = false, calls = 0;
    const p = plan();
    const fetchImpl = async () => ({ status: 200, headers: { get: n => n === 'content-type' ? 'application/json' : n === 'content-length' ? length : null },
      body: { getReader: () => ({ read: async () => { calls++; return i < chunks.length ? { value: chunks[i++], done: false } : { done: true }; },
        cancel: async () => { cancelled = true; } }) } });
    await assert.rejects(p.run(approval(p), { env, fetchImpl }), /failed|timed out/);
    assert(calls <= 4097);
    if (calls) assert(cancelled);
  }
});

test('late fetch response body gets cancelled after deadline even if fetch ignores abort', async () => {
  const p = prepareAnthropic(config, messages, { ...opts, timeoutMs: 10 });
  let release, cancelled = false;
  const late = new Promise(resolve => { release = resolve; });
  const result = p.run(approval(p), { env, fetchImpl: () => late });
  await assert.rejects(result, /timed out/);
  release({ status: 200, body: { cancel: () => { cancelled = true; return new Promise(() => {}); } } });
  await new Promise(resolve => setImmediate(resolve));
  assert(cancelled);
});

test('abort inside credential lookup prevents calling transport', async () => {
  const p = plan();
  const ctrl = new AbortController();
  let calls = 0;
  const e = { get ANTHROPIC_API_KEY() { ctrl.abort(); return key; } };
  await assert.rejects(p.run(approval(p), { env: e, signal: ctrl.signal, fetchImpl: async () => { calls++; return json(reply()); } }), /cancelled/);
  assert.equal(calls, 0);
});

test('invalid or rolled-back monotonic clock prevents dispatch, and a fast data stream cannot starve its deadline', async () => {
  const { performance } = require('node:perf_hooks');
  const original = performance.now;
  try {
    for (const times of [[NaN], [Infinity], [-1], [100, 99], [100, Infinity], [100, 500]]) {
      let i = 0; performance.now = () => times[Math.min(i++, times.length - 1)];
      const p = prepareAnthropic(config, messages, { ...opts, timeoutMs: 30 });
      await assert.rejects(p.run(approval(p), { env, fetchImpl: () => assert.fail('clock must prevent dispatch') }), /clock|timed out/);
    }
    let ticks = 0, reads = 0, cancelled = false;
    performance.now = () => ticks++;
    const p = prepareAnthropic(config, messages, { ...opts, timeoutMs: 20 });
    await assert.rejects(p.run(approval(p), { env, fetchImpl: async () => ({
      status: 200, headers: { get: n => n === 'content-type' ? 'application/json' : null },
      body: { getReader: () => ({
        read: async () => { reads++; return { done: false, value: Buffer.from(' ') }; },
        cancel: () => { cancelled = true; return new Promise(() => {}); },
      }) },
    }) }), /timed out/);
    assert(reads > 0 && reads < 20);
    assert(cancelled);
  } finally { performance.now = original; }
});

test('independent monotonic deadline rejects a valid chunked response if performance clock freezes', async () => {
  const { performance } = require('node:perf_hooks');
  const original = performance.now;
  const bytes = Buffer.from(JSON.stringify(reply()));
  try {
    performance.now = () => 100;
    for (const timeoutMs of [1, 50]) {
      let n = 0, issued = false, cancelled = false;
      const p = prepareAnthropic(config, messages, { ...opts, timeoutMs });
      const start = process.hrtime.bigint();
      await assert.rejects(p.run(approval(p), { env, fetchImpl: async () => (issued = true, {
        status: 200, headers: { get: name => name === 'content-type' ? 'application/json' : null },
        body: { cancel: () => { cancelled = true; }, getReader: () => ({
          read: async () => {
            if (n++ === 0) {
              const until = process.hrtime.bigint() + BigInt(timeoutMs + 3) * 1000000n;
              while (process.hrtime.bigint() < until) { /* timer cannot run during this read */ }
            }
            if (n <= 3999) return { done: false, value: Buffer.from(' ') };
            if (n === 4000) return { done: false, value: bytes };
            return { done: true };
          },
          cancel: () => { cancelled = true; },
        }) },
      }) }), /timed out/);
      assert(process.hrtime.bigint() - start >= BigInt(timeoutMs) * 1000000n);
      if (issued) assert(cancelled);
      if (timeoutMs === 50) assert(n > 0, "larger deadline must reach the hostile read");
    }
  } finally { performance.now = original; }
});

test('high-resolution monotonic clock invalidity and rollback cannot dispatch a request', async () => {
  const original = process.hrtime.bigint;
  try {
    for (const ticks of [[NaN], [-1n], [100n, 99n], [100n, null]]) {
      let i = 0;
      process.hrtime.bigint = () => ticks[Math.min(i++, ticks.length - 1)];
      const p = plan();
      await assert.rejects(p.run(approval(p), { env, fetchImpl: () => assert.fail('invalid independent clock must prevent dispatch') }), /clock/);
    }
  } finally { process.hrtime.bigint = original; }
});
