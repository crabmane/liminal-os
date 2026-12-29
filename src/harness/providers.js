'use strict';
// Provider-neutral model adapters. Each turns the harness's own message list into one
// provider request and its reply back into { text, toolCalls, usage }. No adapter ever falls
// back to another provider, and a failure is reported as a failure.
//
// Internal message: { role: 'system'|'user'|'assistant'|'tool', content,
//   toolCalls?: [{ id, name, arguments }], toolCallId?, toolName? }
const { localTag } = require('../core/ollama');
const netLog = require('../core/net-log');
const { claudeConverse, CLAUDE_MODEL } = require('../core/crew-chat');

const KINDS = Object.freeze({
  ollama: 'Ollama (local)',
  magnitude: 'Magnitude (local)',
  'openai-compatible': 'OpenAI-compatible (llama.cpp, LM Studio, OpenRouter, OpenAI)',
  'claude-code': 'Claude Code (your own sign-in)',
  scripted: 'Scripted (not AI)',
  worker: 'On a worker machine (Relay Tower)',
});
// What a worker machine may run for the colony: models on that machine only. An OpenAI-compatible
// endpoint is not offered, so a worker never fetches a URL the coordinator chose.
const ON_WORKER = Object.freeze(['ollama', 'claude-code', 'scripted']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const KEY_ENV = /^[A-Z][A-Z0-9_]{1,63}$/;
const MAX_RESPONSE = 1024 * 1024;
const MAX_SCRIPT = 50;
const MAGNITUDE_ENDPOINT = 'http://127.0.0.1:10100/inference/v1';
// Ollama silently cuts a conversation longer than its context, so each request asks for one that
// fits. The sizes double, because a different size makes Ollama load the model again. A model's own
// context length is only known by asking Ollama first, so the cap here is fixed; Ollama itself
// lowers a larger request to what the model can do.
const MIN_CONTEXT = 4096, MAX_CONTEXT = 131072;
const MARGIN = 1.3; // the estimate counts bytes, and code or Chinese text takes more tokens than it says
const REPLY_ROOM = 2048; // left for the reply when the task sets no cap on it

function endpointUrl(raw, { remote = false } = {}) {
  let u;
  try { u = new URL(raw); } catch { throw Error('Enter the endpoint as a URL, for example http://127.0.0.1:8080/v1'); }
  if (u.username || u.password) throw Error('Put no user name or password in the endpoint URL; use a key variable instead.');
  if (u.search || u.hash) throw Error('The endpoint URL takes no query or fragment.');
  const loop = LOOPBACK_HOSTS.has(u.hostname);
  if (u.protocol === 'http:' && !loop) throw Error('Plain http is only allowed for this computer (127.0.0.1). Use https for a remote endpoint.');
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw Error('The endpoint must be http or https.');
  if (!loop && !remote) throw Error('This endpoint is on another machine. Turn on "allow remote endpoint" to use it.');
  return { url: u.origin + u.pathname.replace(/\/+$/, ''), loopback: loop };
}

// Checks a stored provider config and returns a clean copy. Keys are never part of it: only the
// name of the environment variable that holds one.
function validate(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Choose a provider.');
  const allowed = { magnitude: ['kind', 'model'], ollama: ['kind', 'model', 'endpoint'], 'openai-compatible': ['kind', 'model', 'endpoint', 'keyEnv', 'remote'],
    'claude-code': ['kind', 'model'], scripted: ['kind', 'script'], worker: ['kind', 'worker', 'provider'] }[config.kind];
  if (!allowed) throw Error('Choose a provider: ' + Object.keys(KINDS).join(', ') + '.');
  for (const k of Object.keys(config)) if (!allowed.includes(k)) throw Error(`A ${config.kind} provider takes no "${k}" setting.`);
  if (config.kind === 'worker') {
    const worker = config.worker == null || config.worker === '' ? null : String(config.worker);
    if (worker !== null && !UUID.test(worker)) throw Error('Choose an enrolled worker, or any worker.');
    const inner = config.provider;
    if (!inner || typeof inner !== 'object' || Array.isArray(inner) || !ON_WORKER.includes(inner.kind)) throw Error('A worker runs Ollama, Claude Code or the scripted demo on its own machine.');
    // A worker always uses its own Ollama at 127.0.0.1:11434, so no endpoint is kept.
    const provider = inner.kind === 'ollama' ? validate({ kind: 'ollama', model: inner.model }) : validate(inner);
    return { kind: 'worker', worker, provider };
  }
  if (config.kind === 'ollama') {
    let model = String(config.model || '').trim();
    if (model && !model.includes(':')) model += ':latest';
    if (!localTag(model)) throw Error('Choose a local Ollama model such as qwen3:8b. Cloud models are not used.');
    const { url, loopback } = endpointUrl(config.endpoint || 'http://127.0.0.1:11434');
    if (!loopback) throw Error('Ollama is only used on this computer (127.0.0.1).');
    return { kind: 'ollama', model, endpoint: url };
  }
  if (config.kind === 'magnitude') {
    const model = String(config.model || '').trim();
    if (!MODEL.test(model) || model.includes('://') || model.includes('..')) throw Error('Enter the exact downloaded Magnitude model ID.');
    return { kind: 'magnitude', model };
  }
  if (config.kind === 'openai-compatible') {
    const model = String(config.model || '').trim();
    if (!MODEL.test(model)) throw Error('Enter the model name the endpoint expects.');
    const remote = config.remote === true;
    const { url, loopback } = endpointUrl(String(config.endpoint || ''), { remote });
    const keyEnv = config.keyEnv == null || config.keyEnv === '' ? null : String(config.keyEnv);
    if (keyEnv !== null && !KEY_ENV.test(keyEnv)) throw Error('The key variable must be an environment variable name such as OPENROUTER_API_KEY.');
    if (!loopback && !keyEnv) throw Error('A remote endpoint needs the name of the environment variable that holds its key.');
    return { kind: 'openai-compatible', model, endpoint: url, keyEnv, remote: !loopback };
  }
  if (config.kind === 'claude-code') {
    const model = config.model == null ? '' : String(config.model).trim();
    if (model && !CLAUDE_MODEL.test(model)) throw Error('Enter a Claude Code model name such as sonnet, or leave it blank.');
    return { kind: 'claude-code', model };
  }
  const script = config.script;
  if (!Array.isArray(script) || !script.length || script.length > MAX_SCRIPT) throw Error(`A scripted provider needs 1–${MAX_SCRIPT} turns.`);
  return {
    kind: 'scripted',
    script: script.map((turn) => {
      if (!turn || typeof turn !== 'object' || Object.keys(turn).some(k => !['say', 'tool'].includes(k))) throw Error('Each scripted turn has only "say" and "tool".');
      const say = turn.say == null ? '' : String(turn.say).slice(0, 2000);
      if (turn.tool == null) return { say };
      if (typeof turn.tool.name !== 'string' || !turn.tool.arguments || typeof turn.tool.arguments !== 'object') throw Error('A scripted tool turn needs a name and arguments.');
      return { say, tool: { name: turn.tool.name, arguments: turn.tool.arguments } };
    }),
  };
}

const label = (c) => c.kind === 'worker' ? `${label(c.provider)} on ${c.worker ? 'worker ' + c.worker.slice(0, 8) : 'any worker'}`
  : c.kind === 'scripted' ? 'scripted (not AI)' : c.kind === 'claude-code' ? 'Claude Code ' + (c.model || 'default') : `${c.kind} ${c.model}`;
// The provider that actually answers: for a worker, the one it runs.
const base = (c) => c.kind === 'worker' ? c.provider : c;
const isScripted = (c) => base(c).kind === 'scripted';
const estimate = (s) => Math.ceil(Buffer.byteLength(typeof s === 'string' ? s : JSON.stringify(s)) / 4);
function contextSize(tokens) {
  let size = MIN_CONTEXT;
  while (size < tokens && size < MAX_CONTEXT) size *= 2;
  return size;
}

// An error that means the model could not be reached at all: nothing answered, or the service
// said it is unavailable. The runner moves to an agent's fallback only on these. A refusal, a
// wrong key, a missing model or a bad answer is a setting to fix, and fails the task with its reason.
const unreachable = (message) => Object.assign(Error(message), { unreachable: true });
async function postJSON(url, body, { headers = {}, signal, timeoutMs, name, privateError = false }) {
  const controller = AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(timeoutMs)]);
  let res;
  try {
    // A redirect is never followed: the task's text goes to the address the owner set and no other.
    res = await netLog.sent({ to: url, why: 'model', by: 'crew' }, () => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller, redirect: 'manual' }));
  } catch (e) {
    if (signal?.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
    if (e?.name === 'TimeoutError') throw unreachable(`${name} did not answer within ${Math.round(timeoutMs / 1000)} s.`);
    throw unreachable(`Could not reach ${name} at ${new URL(url).origin}. Is it running?`);
  }
  // Something answered, with another address. That is a setting to fix, not a model that is
  // away: the task fails with this reason and no fallback is asked.
  if (res.status >= 300 && res.status < 400) {
    try { await res.body?.cancel(); } catch {}
    throw Error(`${name} at ${new URL(url).origin} answered with a redirect (HTTP ${res.status}) and was not followed. Check its address.`);
  }
  const reader = res.body?.getReader();
  const chunks = []; let size = 0;
  for (;;) {
    let part;
    try { part = reader ? await reader.read() : { done: true }; }
    catch (e) {
      if (signal?.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
      // The address answered and the reply never came whole: no model's answer was had, so this is
      // a model that is away, like one that never answered at all.
      if (e?.name === 'TimeoutError') throw unreachable(`${name} began to answer and did not finish within ${Math.round(timeoutMs / 1000)} s.`);
      throw unreachable(`${name} closed the connection before its reply was complete.`);
    }
    if (part.done) break;
    size += part.value.length;
    if (size > MAX_RESPONSE) { try { await reader.cancel(); } catch {} throw Error(`${name}'s reply was larger than ${MAX_RESPONSE / 1024} KB.`); }
    chunks.push(part.value);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  let json = null;
  try { json = JSON.parse(text); } catch {}
  if (!res.ok) {
    // 502, 503 and 504 are the service saying it cannot answer now; any other status is an answer.
    const gone = [502, 503, 504].includes(res.status);
    if (privateError) throw Object.assign(Error(`${name} answered ${res.status}.`), gone ? { unreachable: true } : {});
    const why = json?.error?.message || json?.error || text.slice(0, 200);
    throw Object.assign(Error(`${name} answered ${res.status}: ${String(why).slice(0, 300)}`), gone ? { unreachable: true } : {});
  }
  if (!json || typeof json !== 'object') throw Error(`${name} did not answer with JSON.`);
  return json;
}

function parseArgs(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') { try { const v = JSON.parse(raw || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {} }
  return null; // the runner reports bad arguments back to the model as a tool error
}

async function ollamaChat(c, { messages, tools, signal, timeoutMs, maxOutputTokens }) {
  const body = {
    model: c.model, stream: false, tools,
    messages: messages.map((m) => m.role === 'assistant'
      ? { role: 'assistant', content: m.content || '', ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map(t => ({ function: { name: t.name, arguments: t.arguments || {} } })) } : {}) }
      : m.role === 'tool' ? { role: 'tool', tool_name: m.toolName, content: m.content } : { role: m.role, content: m.content }),
  };
  body.options = { num_ctx: contextSize((estimate(body.messages) + (tools?.length ? estimate(tools) : 0)) * MARGIN + (maxOutputTokens || REPLY_ROOM)),
    ...(maxOutputTokens ? { num_predict: maxOutputTokens } : {}) };
  const j = await postJSON(c.endpoint + '/api/chat', body, { signal, timeoutMs, name: 'Ollama' });
  const msg = j.message;
  if (!msg || typeof msg !== 'object') throw Error('Ollama answered without a message.');
  const toolCalls = (Array.isArray(msg.tool_calls) ? msg.tool_calls : []).map((t, i) => ({ id: 'call_' + i, name: String(t?.function?.name || ''), arguments: parseArgs(t?.function?.arguments) }));
  const exact = Number.isSafeInteger(j.prompt_eval_count) && Number.isSafeInteger(j.eval_count);
  return { text: typeof msg.content === 'string' ? msg.content : '', toolCalls, model: String(j.model || c.model),
    ...(j.done_reason === 'length' ? { truncated: true } : {}),
    usage: exact ? { input: j.prompt_eval_count, output: j.eval_count, estimated: false } : { input: estimate(body.messages), output: estimate(msg), estimated: true } };
}

async function openaiChat(c, { messages, tools, signal, timeoutMs, env, maxOutputTokens, privateError = false }) {
  const headers = {};
  if (c.keyEnv) {
    const key = env[c.keyEnv];
    if (!key) throw Error(`Set the environment variable ${c.keyEnv} to this endpoint's key, then start LIMINAL OS again.`);
    headers.authorization = 'Bearer ' + key;
  }
  // OpenAI's own API names the reply cap differently from the servers that copy it.
  const capField = new URL(c.endpoint).hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
  const body = {
    model: c.model, stream: false, tools,
    ...(maxOutputTokens ? { [capField]: maxOutputTokens } : {}),
    messages: messages.map((m) => m.role === 'assistant'
      ? { role: 'assistant', content: m.content || null, ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map(t => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.arguments || {}) } })) } : {}) }
      : m.role === 'tool' ? { role: 'tool', tool_call_id: m.toolCallId, content: m.content } : { role: m.role, content: m.content }),
  };
  const j = await postJSON(c.endpoint + '/chat/completions', body, { headers, signal, timeoutMs, name: new URL(c.endpoint).host, privateError });
  const msg = j.choices?.[0]?.message;
  if (!msg || typeof msg !== 'object') throw Error('The endpoint answered without a message.');
  const toolCalls = (Array.isArray(msg.tool_calls) ? msg.tool_calls : []).map((t, i) => ({ id: String(t?.id || 'call_' + i).slice(0, 80), name: String(t?.function?.name || ''), arguments: parseArgs(t?.function?.arguments) }));
  const u = j.usage;
  const exact = Number.isSafeInteger(u?.prompt_tokens) && Number.isSafeInteger(u?.completion_tokens);
  return { text: typeof msg.content === 'string' ? msg.content : '', toolCalls, model: String(j.model || c.model),
    ...(j.choices[0].finish_reason === 'length' ? { truncated: true } : {}),
    usage: exact ? { input: u.prompt_tokens, output: u.completion_tokens, estimated: false } : { input: estimate(body.messages), output: estimate(msg), estimated: true } };
}

// Claude Code runs with all of its own tools off, so the harness's tools are offered through a
// small JSON protocol in the prompt and the reply must be one JSON object.
function claudeProtocol(tools) {
  return [
    'You work inside the LIMINAL OS harness. You cannot use any tool of your own.',
    'The harness offers these tools (JSON Schema): ' + JSON.stringify(tools.map(t => t.function)),
    'Reply with exactly one JSON object and nothing else.',
    'To use one tool: {"say": "<short note>", "tool": {"name": "<tool>", "arguments": {...}}}',
    'When the task is finished: {"say": "<your final answer>", "done": true}',
  ].join('\n');
}
function claudeTranscript(messages) {
  return messages.filter(m => m.role !== 'system').map((m) => {
    if (m.role === 'user') return 'User: ' + m.content;
    if (m.role === 'tool') return `Tool result (${m.toolName}): ` + m.content;
    const t = m.toolCalls?.[0];
    return 'You: ' + JSON.stringify(t ? { say: m.content || '', tool: { name: t.name, arguments: t.arguments } } : { say: m.content || '', done: true });
  }).join('\n\n') + '\n\nYour reply (one JSON object):';
}
function parseClaude(text) {
  const raw = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let j;
  try { j = JSON.parse(raw); } catch { return { text, toolCalls: [], protocolError: 'Your reply was not one JSON object. Reply with exactly one JSON object as described.' }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { text, toolCalls: [], protocolError: 'Reply with one JSON object.' };
  const say = typeof j.say === 'string' ? j.say : '';
  if (j.tool && typeof j.tool === 'object') return { text: say, toolCalls: [{ id: 'call_0', name: String(j.tool.name || ''), arguments: parseArgs(j.tool.arguments) }] };
  if (j.done === true) return { text: say, toolCalls: [] };
  return { text, toolCalls: [], protocolError: 'Use either "tool" or "done": true in your reply.' };
}
// The launcher's own words (src/core/crew-chat.js) for Claude Code not being there to answer.
const CLAUDE_GONE = /^(No native Claude Code executable|Could not start Claude Code\.|Claude Code did not answer within )/;
async function claudeChat(c, { messages, tools, signal, timeoutMs, claudeExecutable, launch, env }) {
  const system = messages.find(m => m.role === 'system')?.content || '';
  const input = claudeTranscript(messages);
  try {
    const r = await claudeConverse({ executable: claudeExecutable?.(), launch, env, system: system + '\n\n' + claudeProtocol(tools), messages: [], model: c.model, signal, timeout: timeoutMs, input, maxText: 64 * 1024 });
    const out = parseClaude(r.text);
    const exact = r.usage && r.usage.input !== null && r.usage.output !== null;
    return { ...out, model: r.model, usage: exact ? { input: r.usage.input, output: r.usage.output, estimated: false } : { input: estimate(system + input), output: estimate(r.text), estimated: true } };
  } catch (e) {
    if (signal?.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
    if (e instanceof Error && CLAUDE_GONE.test(e.message)) e.unreachable = true;
    throw e;
  }
}

// Replays a fixed script: one turn per model step. Only for tests and an explicit demo; every
// task that uses it is marked scripted.
async function scriptedChat(c, { messages, signal }) {
  if (signal?.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
  const turn = c.script[messages.filter(m => m.role === 'assistant').length];
  if (!turn) return { text: 'The script has ended.', toolCalls: [], model: 'script', usage: { input: 0, output: 0, estimated: false } };
  return { text: turn.say, toolCalls: turn.tool ? [{ id: 'call_0', name: turn.tool.name, arguments: turn.tool.arguments }] : [], model: 'script', usage: { input: 0, output: 0, estimated: false } };
}

// Fixed loopback route. The optional key exists only in the launch environment.
async function magnitudeChat(config, request) {
  const c = validate(config);
  const keyEnv = request.env.MAGNITUDE_API_KEY ? 'MAGNITUDE_API_KEY' : null;
  if (keyEnv && !/^[!-~]{1,2048}$/.test(request.env[keyEnv])) throw Error('Invalid Magnitude key in launch environment.');
  return openaiChat({ ...c, endpoint: MAGNITUDE_ENDPOINT, keyEnv }, { ...request, privateError: true });
}

const ADAPTERS = { magnitude: magnitudeChat, ollama: ollamaChat, 'openai-compatible': openaiChat, 'claude-code': claudeChat, scripted: scriptedChat };
function chat(config, request) {
  if (!Object.hasOwn(ADAPTERS, config.kind)) return Promise.reject(Error('A worker provider is run through the Relay Tower, not on this computer.'));
  return ADAPTERS[config.kind](config, { env: process.env, ...request });
}

module.exports = { KINDS, ON_WORKER, validate, chat, label, base, isScripted, endpointUrl, parseClaude, claudeTranscript, estimate };
