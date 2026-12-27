'use strict';
// Provider-neutral model adapters. Each turns the harness's own message list into one
// provider request and its reply back into { text, toolCalls, usage }. No adapter ever falls
// back to another provider, and a failure is reported as a failure.
//
// Internal message: { role: 'system'|'user'|'assistant'|'tool', content,
//   toolCalls?: [{ id, name, arguments }], toolCallId?, toolName? }
const {performance}=require('node:perf_hooks');
const { localTag } = require('../core/ollama');
const { claudeConverse, CLAUDE_MODEL } = require('../core/crew-chat');
const {redact}=require('./tools');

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
const MAX_WORKER_FREE_MIB = 1 << 24; // matches the existing worker platform memory bound
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const KEY_ENV = /^[A-Z][A-Z0-9_]{1,63}$/;
const MAX_RESPONSE = 1024 * 1024;
const MAX_SCRIPT = 50;
const ADVISORY=Object.freeze({endpoint:'http://127.0.0.1:11434',maxOutputTokens:256,maxInputTokens:4096,maxTextBytes:1024,maxResponseBytes:64*1024,maxChunks:1024,maxTimeoutMs:30000});
const BYTE_VIEW=Object.getPrototypeOf(Uint8Array.prototype);
const BYTE_LENGTH=Object.getOwnPropertyDescriptor(BYTE_VIEW,'byteLength').get;
const BYTE_BUFFER=Object.getOwnPropertyDescriptor(BYTE_VIEW,'buffer').get;
const BYTE_OFFSET=Object.getOwnPropertyDescriptor(BYTE_VIEW,'byteOffset').get;
const MAGNITUDE_ENDPOINT = 'http://127.0.0.1:10100/inference/v1';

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

// Optional coordinator-only constraint. No model payload, provider URL,
// automatic fallback or additional permission is derived from this value.
function workerMemoryFloor(config) {
  if (!Object.hasOwn(config,'minFreeMiB')) return undefined;
  const field=Object.getOwnPropertyDescriptor(config,'minFreeMiB');
  if(config.kind!=='worker'||config.provider?.kind!=='ollama'||!field||!Object.hasOwn(field,'value')||
    !Number.isSafeInteger(field.value)||field.value<1||field.value>MAX_WORKER_FREE_MIB)
    throw Error('A worker Ollama free-memory minimum must be a whole number from 1 to 16,777,216 MiB.');
  return field.value;
}

// Checks a stored provider config and returns a clean copy. Keys are never part of it: only the
// name of the environment variable that holds one.
function validate(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Choose a provider.');
  const allowed = { magnitude: ['kind', 'model'], ollama: ['kind', 'model', 'endpoint'], 'openai-compatible': ['kind', 'model', 'endpoint', 'keyEnv', 'remote'],
    'claude-code': ['kind', 'model'], scripted: ['kind', 'script'], worker: ['kind', 'worker', 'provider', 'minFreeMiB'] }[config.kind];
  if (!allowed) throw Error('Choose a provider: ' + Object.keys(KINDS).join(', ') + '.');
  for (const k of Object.keys(config)) if (!allowed.includes(k)) throw Error(`A ${config.kind} provider takes no "${k}" setting.`);
  if (config.kind === 'worker') {
    const worker = config.worker == null || config.worker === '' ? null : String(config.worker);
    if (worker !== null && !UUID.test(worker)) throw Error('Choose an enrolled worker, or any worker.');
    const inner = config.provider;
    if (!inner || typeof inner !== 'object' || Array.isArray(inner) || !ON_WORKER.includes(inner.kind)) throw Error('A worker runs Ollama, Claude Code or the scripted demo on its own machine.');
    // A worker always uses its own Ollama at 127.0.0.1:11434, so no endpoint is kept.
    const provider = inner.kind === 'ollama' ? validate({ kind: 'ollama', model: inner.model }) : validate(inner);
    const minFreeMiB=workerMemoryFloor(config);
    return { kind: 'worker', worker, provider, ...(minFreeMiB===undefined?{}:{minFreeMiB}) };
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

const label = (c) => c.kind === 'worker' ? `${label(c.provider)} on ${c.worker ? 'worker ' + c.worker.slice(0, 8) : 'any worker'}` + (Object.hasOwn(c,'minFreeMiB') ? ' · minimum '+c.minFreeMiB+' MiB worker-reported free RAM' : '')
  : c.kind === 'scripted' ? 'scripted (not AI)' : c.kind === 'claude-code' ? 'Claude Code ' + (c.model || 'default') : `${c.kind} ${c.model}`;
// The provider that actually answers: for a worker, the one it runs.
const base = (c) => c.kind === 'worker' ? c.provider : c;
const isScripted = (c) => base(c).kind === 'scripted';
const estimate = (s) => Math.ceil(Buffer.byteLength(typeof s === 'string' ? s : JSON.stringify(s)) / 4);

async function postJSON(url, body, { headers = {}, signal, timeoutMs, name, privateError = false,maxResponse=MAX_RESPONSE,strictUTF8=false,advisoryCheck }) {
  const controller = AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(timeoutMs)]);
  let res;
  try {
    advisoryCheck?.();
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller, redirect: 'error' });
    advisoryCheck?.();
  } catch (e) {
    if (signal?.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
    if (e?.name === 'TimeoutError') throw Error(`${name} did not answer within ${Math.round(timeoutMs / 1000)} s.`);
    throw Error(`Could not reach ${name} at ${new URL(url).origin}. Is it running?`);
  }
  const reader = res.body?.getReader();
  const chunks = []; let size = 0;
  try {
    for (;;) {
      advisoryCheck?.();
      const { done, value } = reader ? await reader.read() : { done: true };
      advisoryCheck?.();
      if(advisoryCheck){
        if(typeof done!=='boolean'||(done&&value!==undefined))throw advisoryError();
        if(!done){
          // Real Fetch streams yield byte arrays. Refuse malformed/empty
          // values and cap fragment count independently of byte count.
          if(!(value instanceof Uint8Array)||Object.hasOwn(value,'length')||Object.hasOwn(value,'byteLength'))throw advisoryError();
          const n=BYTE_LENGTH.call(value);
          if(!Number.isSafeInteger(n)||n<=0||chunks.length>=ADVISORY.maxChunks||n>maxResponse-size)throw advisoryError();
          // Copy only the proven bounded byte view, not an untrusted length
          // or iterator. A later read cannot mutate an earlier retained chunk.
          chunks.push(Buffer.from(Buffer.from(BYTE_BUFFER.call(value),BYTE_OFFSET.call(value),n)));size+=n;
          advisoryCheck();continue;
        }
      }
      if (done) break;
      size += value.length;
      if (size > maxResponse) { await reader.cancel(); throw Error(`${name}'s reply was larger than ${maxResponse / 1024} KB.`); }
      chunks.push(value);
    }
  } catch (e) {
    if (signal?.aborted) throw Object.assign(Error('Stopped.'), { aborted: true });
    throw e;
  }
  advisoryCheck?.();
  const bytes=Buffer.concat(chunks);
  const text = strictUTF8?new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes):bytes.toString('utf8');
  advisoryCheck?.();
  let json = null;
  try { json = strictUTF8?strictAdvisoryJSON(text):JSON.parse(text); } catch {}
  advisoryCheck?.();
  if (!res.ok) {
    if (privateError) throw Error(`${name} answered ${res.status}.`);
    const why = json?.error?.message || json?.error || text.slice(0, 200);
    throw Error(`${name} answered ${res.status}: ${String(why).slice(0, 300)}`);
  }
  if (!json || typeof json !== 'object') throw Error(`${name} did not answer with JSON.`);
  advisoryCheck?.();
  return json;
}

function parseArgs(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') { try { const v = JSON.parse(raw || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {} }
  return null; // the runner reports bad arguments back to the model as a tool error
}

async function ollamaChat(c, { messages, tools, signal, timeoutMs,maxOutputTokens,advisoryMaxOutputTokens,advisoryCheck }) {
  const body = {
    model: c.model, stream: false, tools,
    ...(maxOutputTokens ? { options: { num_predict: maxOutputTokens } } : {}),
    messages: messages.map((m) => m.role === 'assistant'
      ? { role: 'assistant', content: m.content || '', ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map(t => ({ function: { name: t.name, arguments: t.arguments || {} } })) } : {}) }
      : m.role === 'tool' ? { role: 'tool', tool_name: m.toolName, content: m.content } : { role: m.role, content: m.content }),
  };
  const advisory=advisoryMaxOutputTokens!==undefined;
  if(advisory){
    // This branch is reachable only after the explicit advisory validator.
    // No tool definitions or hidden thinking request, no streaming.
    delete body.tools;body.think=false;body.keep_alive=0;body.options={num_ctx:ADVISORY.maxInputTokens,num_predict:advisoryMaxOutputTokens};
  }
  advisoryCheck?.();
  const j = await postJSON(c.endpoint + '/api/chat', body, { signal, timeoutMs, name: 'Ollama',...(advisory?{privateError:true,maxResponse:ADVISORY.maxResponseBytes,strictUTF8:true,advisoryCheck}:{}) });
  if(advisory){
    advisoryCheck();
    const result=advisoryOllamaReply(c,j,body.messages,advisoryMaxOutputTokens);
    advisoryCheck();return result;
  }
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

// Advisory calls are intentionally narrower than ordinary harness tasks.
// They never offer tools, other providers, arbitrary routes or hidden traces.
const advisoryError=()=>Error('Local advisory response unavailable or refused.');
const ownExact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),'value'));
const plainArray=(a,min,max)=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length>=min&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>Object.getOwnPropertyDescriptor(a,String(i))).every(d=>d&&Object.hasOwn(d,'value'));
const visible=(text,limit)=>typeof text==='string'&&text.length<=limit&&Buffer.byteLength(text,'utf8')<=limit&&text.trim().length>0&&redact(text)===text&&!/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(text)&&!/[\x00-\x08\x0b-\x1f\x7f-\x9f]/u.test(text)&&!/<\/?(?:think|thinking|analysis|reasoning)(?:[\s>]|$)/i.test(text);
const count=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
function advisoryConfig(config){
  if(ownExact(config,['kind','model','endpoint'])&&config.kind==='ollama'&&config.endpoint===ADVISORY.endpoint&&localTag(config.model)&&config.model.trim()===config.model&&redact(config.model)===config.model)return validate(config);
  if(ownExact(config,['kind','script'])&&config.kind==='scripted'&&plainArray(config.script,1,MAX_SCRIPT)&&config.script.every(t=>ownExact(t,['say'])&&visible(t.say,ADVISORY.maxTextBytes)))return validate(config);
  throw advisoryError();
}
// Match existing provider-wire strict duplicate/escape/depth discipline;
// parse bounded JSON only, no ambiguous overwritten tool/usage fields.
function strictAdvisoryJSON(text){
  if(!text||text.charCodeAt(0)===0xfeff)throw advisoryError();
  const value=JSON.parse(text),stack=[],scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g,colon=/\s*:/y;let token;
  while((token=scan.exec(text))){
    const s=token[0];
    if(s==='{'||s==='['){stack.push(s==='{'?new Set():null);if(stack.length>32)throw advisoryError();}
    else if(s==='}'||s===']')stack.pop();
    else if(s[0]==='"'&&stack.at(-1) instanceof Set){colon.lastIndex=scan.lastIndex;if(colon.test(text)){const k=JSON.parse(s),keys=stack.at(-1);if(keys.has(k))throw advisoryError();keys.add(k);}}
  }
  return value;
}
function advisoryOllamaReply(c,j,messages,max){
  const msg=j?.message,rootFields=['model','created_at','message','done','done_reason','total_duration','load_duration','prompt_eval_count','prompt_eval_cached_count','prompt_eval_duration','eval_count','eval_duration','logprobs'];
  if(!j||Array.isArray(j)||Object.keys(j).some(k=>!rootFields.includes(k))||j.done!==true||j.model!==c.model||!msg||Array.isArray(msg)||Object.keys(msg).some(k=>!['role','content','tool_calls','thinking'].includes(k))||(Object.hasOwn(msg,'thinking')&&typeof msg.thinking!=='string'&&msg.thinking!==null)||msg.role!=='assistant'||!visible(msg.content,Math.min(ADVISORY.maxTextBytes,max*4))||
    (Object.hasOwn(msg,'tool_calls')&&(!Array.isArray(msg.tool_calls)||msg.tool_calls.length!==0))||Object.hasOwn(msg,'function_call')||
    Object.hasOwn(j,'tool_calls')||Object.hasOwn(j,'function_call')||Object.hasOwn(j,'error'))throw advisoryError();
  for(const key of ['thinking','reasoning','analysis','reasoning_content']){const trace=msg[key];if(typeof trace==='string'&&trace.trim()&&msg.content.includes(trace.trim()))throw advisoryError();}
  // Only public final content. Never preserve/project msg.thinking, raw reply,
  // model tool metadata or diagnostic text. Usage estimates exclude traces.
  const hasIn=Object.hasOwn(j,'prompt_eval_count'),hasOut=Object.hasOwn(j,'eval_count');
  if((hasIn&&!count(j.prompt_eval_count,ADVISORY.maxInputTokens))||(hasOut&&!count(j.eval_count,max)))throw advisoryError();
  let usage={kind:'unknown',input:null,output:null};
  if(hasIn&&hasOut)usage={kind:'reported',input:j.prompt_eval_count,output:j.eval_count};
  else if(!hasIn&&!hasOut){
    const input=estimate(messages),output=estimate(msg.content);
    if(count(input,ADVISORY.maxInputTokens)&&count(output,max))usage={kind:'estimated-visible',input,output};
  }
  return {text:msg.content,toolCalls:[],model:c.model,usage,finish:j.done_reason==='length'?'length':j.done_reason==='stop'?'stop':'unknown'};
}
async function advisoryChat(config,request){
  const c=advisoryConfig(config);
  if(!ownExact(request,['messages','maxOutputTokens','signal','timeoutMs'])||!plainArray(request.messages,2,2)||
    request.messages.some((m,i)=>!ownExact(m,['role','content'])||m.role!==(i===0?'system':'user')||!visible(m.content,4096))||
    Buffer.byteLength(JSON.stringify(request.messages),'utf8')>8192||!count(request.maxOutputTokens,ADVISORY.maxOutputTokens)||request.maxOutputTokens<1||
    !count(request.timeoutMs,ADVISORY.maxTimeoutMs)||request.timeoutMs<1||!(request.signal instanceof AbortSignal))throw advisoryError();
  if(request.signal.aborted)throw Object.assign(advisoryError(),{aborted:true});
  const {messages,maxOutputTokens,signal:ownerSignal,timeoutMs}=request;
  // Timers can be starved by a long chain of immediately resolved reads.
  // Every advisory boundary checks an independent elapsed deadline too.
  const stop=new AbortController(),signal=AbortSignal.any([ownerSignal,stop.signal]);
  let started,hrStarted;try{started=performance.now();hrStarted=process.hrtime.bigint();}catch{stop.abort();throw advisoryError();}
  let previous=started,hrPrevious=hrStarted;const hrLimit=BigInt(timeoutMs)*1000000n;
  const advisoryCheck=()=>{
    const at=performance.now(),hrAt=process.hrtime.bigint();
    if(signal.aborted||!Number.isFinite(started)||started<0||!Number.isFinite(at)||at<previous||at-started>=timeoutMs||
      typeof hrStarted!=='bigint'||hrStarted<0n||typeof hrAt!=='bigint'||hrAt<hrPrevious||hrAt-hrStarted>=hrLimit){stop.abort();throw advisoryError();}
    previous=at;hrPrevious=hrAt;
  };
  try{
    advisoryCheck();
    if(c.kind==='scripted'){
      const r=await scriptedChat(c,{messages,signal});
      advisoryCheck();
      if(signal.aborted||r.toolCalls.length||!visible(r.text,Math.min(ADVISORY.maxTextBytes,maxOutputTokens*4)))throw advisoryError();
      const result={text:r.text,toolCalls:[],model:'script',usage:{kind:'scripted',input:0,output:0},finish:'scripted'};advisoryCheck();return result;
    }
    const r=await ollamaChat(c,{messages,tools:[],signal,timeoutMs,advisoryMaxOutputTokens:maxOutputTokens,advisoryCheck});
    advisoryCheck();
    if(signal.aborted)throw Object.assign(advisoryError(),{aborted:true});
    return r;
  }catch{stop.abort();throw Object.assign(advisoryError(),ownerSignal.aborted?{aborted:true}:{});}
}

// Dedicated retained handoff uses the already strict fixed-loopback
// advisory wire adapter, not the permissive ordinary agent response parser.
// Convert only complete reported/explicit visible-estimate/scripted usage
// to the existing durable Runner ledger shape; partial usage stays unknown.
async function retainedHandoffChat(config,{messages,maxOutputTokens,signal,timeoutMs}){
  const r=await advisoryChat(config,{messages,maxOutputTokens,signal,timeoutMs});
  if(!['stop','scripted'].includes(r.finish)||!['reported','estimated-visible','scripted'].includes(r.usage.kind))throw advisoryError();
  return {text:r.text,toolCalls:[],model:r.model,usage:{input:r.usage.input,output:r.usage.output,estimated:r.usage.kind==='estimated-visible'}};
}

const ADAPTERS = { magnitude: magnitudeChat, ollama: ollamaChat, 'openai-compatible': openaiChat, 'claude-code': claudeChat, scripted: scriptedChat };
function chat(config, request) {
  if (!Object.hasOwn(ADAPTERS, config.kind)) return Promise.reject(Error('A worker provider is run through the Relay Tower, not on this computer.'));
  // The ordinary API cannot opt into the privileged advisory branch.
  const {advisoryMaxOutputTokens,advisoryCheck,...ordinary}=request;
  return ADAPTERS[config.kind](config, { env: process.env, ...ordinary });
}

module.exports = { KINDS, ON_WORKER, MAX_WORKER_FREE_MIB, workerMemoryFloor, validate, chat, label, base, isScripted, endpointUrl, parseClaude, claudeTranscript, estimate,ADVISORY,advisoryConfig,advisoryChat,retainedHandoffChat };
