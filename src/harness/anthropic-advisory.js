'use strict';
// Standalone direct Messages transport. Not registered with the task runner.
// A trusted caller must first present the exact review and obtain user consent.
const { createHash, randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { hrtime } = require('node:process');
const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const VERSION = '2026-10-21';
const MODEL = /^claude-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEY_ENV = /^ANTHROPIC(?:_[A-Z0-9]+)*_API_KEY$/;
const APPARENT_KEY = /sk-ant-[A-Za-z0-9_-]{12,}/;
const LIMIT = Object.freeze({ requestBytes: 65536, responseBytes: 262144, responseChunks: 4096, textBytes: 65536, messages: 32, maxTokens: 4096, timeoutMs: 120000 });
const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
  && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const only = (x, keys) => object(x) && Reflect.ownKeys(x).every(k => keys.includes(k) && Object.hasOwn(Object.getOwnPropertyDescriptor(x, k), 'value'));
const bounded = (s, n) => typeof s === 'string' && Buffer.byteLength(s) <= n && s.trim() !== '';
function freeze(x) {
  if (x && typeof x === 'object') { for (const v of Object.values(x)) freeze(v); Object.freeze(x); }
  return x;
}
function fail(message) { throw Error(message); }
function validateAnthropic(config) {
  if (!only(config, ['kind', 'model', 'keyEnv']) || config.kind !== 'anthropic-advisory'
      || typeof config.model !== 'string' || config.model.length > 128 || !MODEL.test(config.model)
      || APPARENT_KEY.test(config.model)
      || typeof config.keyEnv !== 'string' || config.keyEnv.length > 64 || !KEY_ENV.test(config.keyEnv)) {
    fail('Choose an exact Claude model ID and an Anthropic API key variable name.');
  }
  return { kind: config.kind, model: config.model, keyEnv: config.keyEnv };
}
function containsSecret(value, key) {
  // Guard raw reflection and common reversible encodings, not arbitrary transformations.
  const b = Buffer.from(key);
  const variants = [key, b.toString('base64'), b.toString('base64url'), b.toString('base64').replace(/=+$/, '')];
  const hex = b.toString('hex');
  let candidate = value;
  for (let i = 0; i < 3; i++) {
    if (variants.some(v => candidate.includes(v)) || candidate.toLowerCase().includes(hex)) return true;
    const next = candidate.replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&#x([0-9a-f]{1,4});/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/&#([0-9]{1,5});/g, (_, d) => String.fromCharCode(Number(d)));
    if (next === candidate) break;
    candidate = next;
  }
  return false;
}
function safeCount(x) { return Number.isSafeInteger(x) && x >= 0 && x <= 1000000000; }
function projectedResponse(data, review, key) {
  if (!object(data) || data.type !== 'message' || data.role !== 'assistant'
      || data.model !== review.body.model || !['end_turn', 'max_tokens'].includes(data.stop_reason)
      || !Array.isArray(data.content) || !data.content.length || data.content.length > 128) fail('Claude returned an unsupported advisory reply.');
  if (data.container != null) fail('Claude returned an unexpected tool container.');
  const parts = [];
  for (const block of data.content) {
    if (!object(block)) fail('Claude returned an unsupported advisory reply.');
    if (block.type === 'thinking' || block.type === 'redacted_thinking') continue; // Never projected or returned.
    if (block.type !== 'text' || typeof block.text !== 'string' || (block.citations != null && (!Array.isArray(block.citations) || block.citations.length))) {
      fail('Claude returned an unsupported advisory reply.');
    }
    parts.push(block.text);
  }
  const text = parts.join('');
  if (!bounded(text, LIMIT.textBytes) || containsSecret(text, key) || APPARENT_KEY.test(text)) fail('Claude returned unsafe or empty advisory text.');
  const counts = { inputTokens: null, outputTokens: null, cacheCreationInputTokens: null, cacheReadInputTokens: null };
  if (data.usage !== undefined && data.usage !== null) {
    if (!object(data.usage)) fail('Claude returned invalid usage counts.');
    const serverTools = data.usage.server_tool_use;
    if (serverTools != null && (!object(serverTools) || Object.values(serverTools).some(n => n !== 0))) {
      fail('Claude reported unexpected server tool use.');
    }
    for (const [name, wire] of Object.entries({ inputTokens: 'input_tokens', outputTokens: 'output_tokens',
      cacheCreationInputTokens: 'cache_creation_input_tokens', cacheReadInputTokens: 'cache_read_input_tokens' })) {
      const n = data.usage[wire];
      if (n !== undefined && n !== null) {
        if (!safeCount(n)) fail('Claude returned invalid usage counts.');
        counts[name] = n;
      }
    }
    if (counts.outputTokens !== null && counts.outputTokens > review.body.max_tokens) fail('Claude reported output over the approved token limit.');
  }
  return freeze({ text, toolCalls: [], stopReason: data.stop_reason, usage: {
    source: counts.inputTokens !== null && counts.outputTokens !== null ? 'reported' : 'unknown',
    ...counts, requestedMaxTokens: review.body.max_tokens,
  } });
}
function prepareAnthropic(config, messages, options) {
  const c = validateAnthropic(config);
  if (!only(options, ['maxTokens', 'timeoutMs']) || !Number.isInteger(options.maxTokens) || options.maxTokens < 1 || options.maxTokens > LIMIT.maxTokens ||
      !Number.isInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > LIMIT.timeoutMs) fail('Choose bounded advisory token and time limits.');
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > LIMIT.messages) fail('Choose a bounded text conversation.');
  const body = { model: c.model, max_tokens: options.maxTokens, messages: [], stream: false };
  for (const [i, msg] of messages.entries()) {
    if (!only(msg, ['role', 'content']) || !bounded(msg.content, LIMIT.requestBytes) || APPARENT_KEY.test(msg.content)) fail('Only bounded text messages without credentials are accepted.');
    if (i === 0 && msg.role === 'system') { body.system = msg.content; continue; }
    const want = body.messages.length % 2 === 0 ? 'user' : 'assistant';
    if (msg.role !== want) fail('Use at most one leading system message and alternating user/assistant messages.');
    body.messages.push({ role: msg.role, content: msg.content });
  }
  if (body.messages.length % 2 !== 1) fail('End the advisory conversation with the user message.');
  const payload = JSON.stringify(body);
  if (Buffer.byteLength(payload) > LIMIT.requestBytes) fail('The advisory request is too large.');
  const review = freeze({ requestId: randomUUID(), endpoint: ENDPOINT, version: VERSION, keyEnv: c.keyEnv, timeoutMs: options.timeoutMs, body });
  const fingerprint = createHash('sha256').update(JSON.stringify(review)).digest('hex');
  let consumed = false;
  return Object.freeze({ review, fingerprint, async run(approval, { env, fetchImpl = globalThis.fetch, signal } = {}) {
    if (consumed || !only(approval, ['approved', 'fingerprint']) || approval.approved !== true || approval.fingerprint !== fingerprint) fail('Approval for this exact advisory request is required.');
    // Consume before any lookup or request, including failure. No retry or fallback.
    consumed = true;
    if (signal?.aborted) fail('Claude advisory request cancelled.');
    const started = performance.now();
    const startedHr = hrtime.bigint();
    if (!Number.isFinite(started) || started < 0 || typeof startedHr !== 'bigint' || startedHr < 0n) fail('Claude advisory clock is invalid.');
    const deadline = started + review.timeoutMs;
    const deadlineHr = startedHr + BigInt(review.timeoutMs) * 1000000n;
    if (!Number.isFinite(deadline) || deadline <= started) fail('Claude advisory clock is invalid.');
    const controller = new AbortController();
    let lastClock = started, lastHr = startedHr;
    function checkDeadline() {
      if (signal?.aborted || controller.signal.aborted) fail('Claude advisory request stopped.');
      const now = performance.now(), nowHr = hrtime.bigint();
      if (!Number.isFinite(now) || now < lastClock || typeof nowHr !== 'bigint' || nowHr < lastHr) fail('Claude advisory clock is invalid.');
      lastClock = now;
      lastHr = nowHr;
      // A frozen performance clock or a stream that keeps the promise queue
      // busy cannot bypass the independent high-resolution elapsed deadline.
      if (now >= deadline || nowHr >= deadlineHr) { controller.abort(); fail('Claude advisory request timed out.'); }
      return Math.min(deadline - now, Number(deadlineHr - nowHr) / 1000000);
    }
    // Only read a named key from the caller's launch environment. Never implicitly access process.env.
    let key;
    try { key = env && Object.hasOwn(env, review.keyEnv) ? env[review.keyEnv] : null; } catch { fail('Claude API key is unavailable.'); }
    if (signal?.aborted) fail('Claude advisory request cancelled.');
    checkDeadline();
    if (typeof key !== 'string' || !/^sk-ant-[A-Za-z0-9_-]{12,500}$/.test(key)) fail('Claude API key is unavailable.');
    if (containsSecret(payload, key)) fail('Credentials may not be placed in advisory messages.');
    const remaining = checkDeadline();
    const cancel = () => controller.abort();
    if (signal) signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, Math.ceil(remaining));
    let reader, response, onAbort, bodyCancelled = false;
    function cancelBody() {
      const target = reader || response?.body;
      if (!target || bodyCancelled) return;
      bodyCancelled = true;
      try { Promise.resolve(target.cancel()).catch(() => {}); } catch {}
    }
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(Error('Claude advisory request stopped or timed out; a server may still process it.'));
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    if (signal?.aborted) cancel();
    const request = async () => {
      checkDeadline();
      const res = await fetchImpl(ENDPOINT, { method: 'POST', body: payload, redirect: 'error', signal: controller.signal,
        headers: { authorization: 'Bearer ' + key, 'anthropic-version': VERSION, 'content-type': 'application/json', 'accept-encoding': 'identity' } });
      response = res;
      // Fetch implementations may ignore abort and deliver a body after our timeout.
      // Stop that late body even though the outer call has already returned.
      try { checkDeadline(); } catch (error) { cancelBody(); throw error; }
      if (res.status !== 200 || res.redirected || (res.url && res.url !== ENDPOINT) ||
          !/^application\/json(?:;|$)/i.test(res.headers?.get('content-type') || '')) fail('Claude did not return a successful JSON response.');
      const encoding = res.headers.get('content-encoding');
      if (encoding !== null && encoding.toLowerCase() !== 'identity') fail('Claude reply was unexpectedly compressed.');
      const length = res.headers.get('content-length');
      if (length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(+length) || +length > LIMIT.responseBytes)) fail('Claude reply is too large.');
      const declared = length === null ? null : +length;
      reader = res.body?.getReader();
      if (!reader) fail('Claude reply has no body.');
      let size = 0;
      const chunks = [];
      for (;;) {
        checkDeadline();
        const next = await reader.read();
        checkDeadline();
        if (next.done) break;
        if (!(next.value instanceof Uint8Array) || next.value.byteLength === 0 || chunks.length >= LIMIT.responseChunks ||
            (size += next.value.byteLength) > LIMIT.responseBytes || (declared !== null && size > declared)) fail('Claude reply exceeds its body limits.');
        chunks.push(Buffer.from(next.value));
      }
      if (declared !== null && declared !== size) fail('Claude reply length differs from its declaration.');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
      const data = JSON.parse(raw);
      if (containsSecret(raw, key) || containsSecret(JSON.stringify(data), key)) fail('Claude reply may contain credentials.');
      checkDeadline();
      const result = projectedResponse(data, review, key);
      checkDeadline();
      return result;
    };
    try { return await Promise.race([aborted, request()]); }
    catch {
      if (signal?.aborted) fail('Claude advisory request cancelled; a server may still process it.');
      if (controller.signal.aborted) fail('Claude advisory request timed out; a server may still process it.');
      // Do not expose errors, response bodies, URLs, or headers from transport/provider code.
      fail('Claude advisory request failed.');
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', cancel);
      controller.signal.removeEventListener('abort', onAbort);
      controller.abort();
      cancelBody();
    }
  }});
}
module.exports = { validateAnthropic, prepareAnthropic, ENDPOINT, VERSION, LIMIT };
