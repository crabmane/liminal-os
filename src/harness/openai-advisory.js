'use strict';
// Standalone direct Chat Completions transport. Not registered with the task runner.
// A trusted caller must first present the exact review and obtain user consent.
const { createHash, randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { hrtime } = require('node:process');
const { redact } = require('./tools');
const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const MODEL = /^(?:gpt-[a-z0-9]+(?:[.-][a-z0-9]+)*|o[1-9][0-9]*(?:-[a-z0-9]+)*)(?![\s\S])/;
const KEY_ENV = /^OPENAI(?:_[A-Z0-9]+)*_API_KEY(?![\s\S])/;
const APPARENT_KEY = /sk-[A-Za-z0-9_-]{12,}/;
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
function validateOpenAI(config) {
  if (!only(config, ['kind', 'model', 'keyEnv']) || config.kind !== 'openai-advisory'
      || typeof config.model !== 'string' || config.model.length > 128 || !MODEL.test(config.model)
      || APPARENT_KEY.test(config.model)
      || typeof config.keyEnv !== 'string' || config.keyEnv.length > 64 || !KEY_ENV.test(config.keyEnv)) {
    fail('Choose an exact OpenAI model ID and an OpenAI API key variable name.');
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
const exact=(x,keys)=>only(x,keys)&&Reflect.ownKeys(x).length===keys.length;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const sameScope=(a,b)=>scopeOk(a)&&scopeOk(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const safeText=(s,n)=>bounded(s,n)&&redact(s)===s&&!APPARENT_KEY.test(s)&&!/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/u.test(s)&&!/<\/?(?:think|thinking|analysis|reasoning)(?:[\s>]|$)/i.test(s);
function count(obj,key) { const n=obj?.[key]; if(n==null)return null; if(!safeCount(n))fail('OpenAI returned invalid usage counts.'); return n; }
// JSON.parse validates the grammar; this bounded token scan rejects duplicate object
// keys including JSON-escaped equivalents rather than silently selecting the last.
function uniqueJson(raw) {
  const result=JSON.parse(raw), stack=[];
  const tokens=/"(?:\\.|[^"\\])*"|[{}\[\]:,]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g;
  let m;
  while((m=tokens.exec(raw))) {
    const t=m[0], top=stack.at(-1);
    if(t==='{')stack.push(new Set());
    else if(t==='[')stack.push(null);
    else if(t==='}'||t===']')stack.pop();
    else if(t.startsWith('"')&&top instanceof Set&&/^\s*:/.test(raw.slice(tokens.lastIndex))) {
      const key=JSON.parse(t);if(top.has(key))fail('OpenAI reply has duplicate fields.');top.add(key);
    }
    if(stack.length>64)fail('OpenAI reply is too deeply nested.');
  }
  return result;
}
// Never trust own properties shadowing typed-array intrinsic lengths, buffers or
// offsets. A real Uint8Array/Buffer may be a subview of a larger backing buffer.
const typedProto=Object.getPrototypeOf(Uint8Array.prototype);
const typedGet=name=>Object.getOwnPropertyDescriptor(typedProto,name).get;
const getByteLength=typedGet('byteLength'),getByteOffset=typedGet('byteOffset'),getBuffer=typedGet('buffer'),getTypedKind=typedGet(Symbol.toStringTag);
function boundedChunk(value,remaining) {
  if(!ArrayBuffer.isView(value)||getTypedKind.call(value)!=='Uint8Array'||
     ['byteLength','byteOffset','buffer','length','constructor',Symbol.toStringTag,Symbol.iterator].some(k=>Object.hasOwn(value,k)))fail('OpenAI reply has invalid body fragment.');
  const length=getByteLength.call(value),offset=getByteOffset.call(value),buffer=getBuffer.call(value);
  if(!Number.isSafeInteger(length)||length<1||length>remaining||!Number.isSafeInteger(offset)||offset<0||
     Object.getPrototypeOf(buffer)!==ArrayBuffer.prototype)fail('OpenAI reply exceeds its body limits.');
  // Construct using intrinsic fields, then copy immediately to detach from
  // mutable transport buffers. No overridable value.length/iteration.
  return Buffer.from(Buffer.from(buffer,offset,length));
}
const actionFields=['tool_calls','tool_call_id','function_call','tools','tool_choice','parallel_tool_calls','function_call_id','functions'];
const privateName=k=>/^(?:reasoning(?:_content|_text|_details|_trace)?|thinking(?:_content|_text|_trace)?|analysis(?:_content|_text|_trace)?|chain_of_thought|scratchpad|thoughts?)$/i.test(k);
const knownFields=(obj,names)=>object(obj)&&Object.keys(obj).every(k=>names.includes(k)||privateName(k));
function reflectedPrivateTrace(value,visible,privateField=false) {
  if(typeof value==='string') {
    const t=value.trim(),v=visible.trim();
    return privateField&&t.length>0&&(v.includes(t)||t.includes(v));
  }
  if(!value||typeof value!=='object')return false;
  for(const [k,child] of Object.entries(value)){
    // Known auxiliary traces are never projected. Refuse exact reflection
    // or nested trace substrings instead of treating them as public content.
    const hidden=privateField||privateName(k);
    if(reflectedPrivateTrace(child,visible,hidden))return true;
  }
  return false;
}
function projectedResponse(data, review, key) {
  if(!knownFields(data,['id','object','created','model','choices','usage','service_tier','system_fingerprint'])||data.object!=='chat.completion'||data.model!==review.body.model||
    !Array.isArray(data.choices)||data.choices.length!==1||actionFields.some(k=>Object.hasOwn(data,k)))fail('OpenAI returned unsupported advisory reply.');
  const c=data.choices[0],m=c?.message;
  if(!knownFields(c,['index','finish_reason','message','logprobs'])||actionFields.some(k=>Object.hasOwn(c,k))||c.index!==0||!['stop','length'].includes(c.finish_reason)||!knownFields(m,['role','content','refusal','annotations','audio','tool_calls','function_call'])||m.role!=='assistant'||
     m.refusal!=null||m.audio!=null||actionFields.some(k=>k!=='tool_calls'&&m[k]!=null)||
     (m.tool_calls!=null&&(!Array.isArray(m.tool_calls)||m.tool_calls.length))||
     (m.annotations!=null&&(!Array.isArray(m.annotations)||m.annotations.length))||c.logprobs!=null)fail('OpenAI returned unsupported advisory reply.');
  const text=m.content;
  if(!safeText(text,LIMIT.textBytes)||containsSecret(text,key)||reflectedPrivateTrace(data,text))fail('OpenAI returned unsafe advisory text.');
  const usage=data.usage; if(usage!=null&&(!object(usage)||actionFields.some(k=>Object.hasOwn(usage,k))||Object.hasOwn(usage,'server_tool_use')))fail('OpenAI returned invalid usage counts.');
  const p=usage?.prompt_tokens_details,o=usage?.completion_tokens_details;
  if((p!=null&&(!object(p)||actionFields.some(k=>Object.hasOwn(p,k))))||(o!=null&&(!object(o)||actionFields.some(k=>Object.hasOwn(o,k)))))fail('OpenAI returned invalid usage details.');
  const inputTokens=count(usage,'prompt_tokens'),outputTokens=count(usage,'completion_tokens'),totalTokens=count(usage,'total_tokens');
  const cacheReadInputTokens=count(p,'cached_tokens'),reasoningTokens=count(o,'reasoning_tokens');
  for(const [parent,fields] of [[p,['audio_tokens']],[o,['audio_tokens','accepted_prediction_tokens','rejected_prediction_tokens']]]) {
    for(const f of fields){const n=count(parent,f);if(n!=null&&n!==0)fail('OpenAI returned unexpected modality usage.');}
  }
  if(outputTokens!==null&&outputTokens>review.body.max_completion_tokens||
     reasoningTokens!==null&&outputTokens!==null&&reasoningTokens>outputTokens||
     cacheReadInputTokens!==null&&inputTokens!==null&&cacheReadInputTokens>inputTokens||
     totalTokens!==null&&inputTokens!==null&&outputTokens!==null&&totalTokens!==inputTokens+outputTokens)fail('OpenAI returned inconsistent usage counts.');
  return freeze({text,toolCalls:[],stopReason:c.finish_reason,usage:{source:inputTokens!==null&&outputTokens!==null?'reported':'unknown',
    inputTokens,outputTokens,reasoningTokens,cacheReadInputTokens,totalTokens,requestedMaxTokens:review.body.max_completion_tokens}});
}
function prepareOpenAI(config,input,{currentScope,readEnv,fetchImpl=globalThis.fetch}={}) {
  const c=validateOpenAI(config);
  if(typeof currentScope!=='function'||typeof readEnv!=='function'||typeof fetchImpl!=='function'||
     !exact(input,['scope','messages','maxOutputTokens','timeoutMs'])||!scopeOk(input.scope)||
     !Number.isInteger(input.maxOutputTokens)||input.maxOutputTokens<1||input.maxOutputTokens>LIMIT.maxTokens||
     !Number.isInteger(input.timeoutMs)||input.timeoutMs<1||input.timeoutMs>LIMIT.timeoutMs)fail('Choose bounded advisory scope, token and time limits.');
  const {scope,messages,maxOutputTokens,timeoutMs}=input,owner={...scope};
  if(!Array.isArray(messages)||Object.getPrototypeOf(messages)!==Array.prototype||messages.length<1||messages.length>LIMIT.messages||
      Reflect.ownKeys(messages).length!==messages.length+1||
      !Array.from({length:messages.length},(_,i)=>Object.hasOwn(Object.getOwnPropertyDescriptor(messages,String(i))??{},'value')).every(Boolean))fail('Choose bounded text messages.');
  const body={model:c.model,messages:[],max_completion_tokens:maxOutputTokens,n:1,stream:false,store:false};
  let conversation=0;
  for(const [i,msg] of messages.entries()){
    if(!exact(msg,['role','content'])||!safeText(msg.content,LIMIT.requestBytes))fail('Only bounded text messages without credentials are accepted.');
    if(i===0&&msg.role==='system'){body.messages.push({role:'developer',content:msg.content});continue;}
    if(msg.role!==(conversation%2===0?'user':'assistant'))fail('Use alternating user and assistant messages.');
    body.messages.push({role:msg.role,content:msg.content});conversation++;
  }
  if(conversation%2!==1)fail('End with a user advisory message.');
  const payload=JSON.stringify(body);
  if(Buffer.byteLength(payload)>LIMIT.requestBytes)fail('The advisory request is too large.');
  function stillCurrent(){try{return sameScope(owner,currentScope());}catch{return false;}}
  if(!stillCurrent())fail('Current owner scope required.');
  const review=freeze({requestId:randomUUID(),endpoint:ENDPOINT,keyEnv:c.keyEnv,organizationId:owner.organizationId,worldId:owner.worldId,timeoutMs,body});
  const fingerprint=createHash('sha256').update(JSON.stringify(review)).digest('hex');
  let consumed=false;
  return Object.freeze({review,fingerprint,async run(approval,{signal}={}){
    if(consumed)fail('Approval for this exact advisory request is required.');
    consumed=true;
    if(!exact(approval,['approved','approvedExternal','fingerprint'])||approval.approved!==true||approval.approvedExternal!==true||
       approval.fingerprint!==fingerprint||!(signal instanceof AbortSignal)||signal.aborted||!stillCurrent())fail('Current explicit external approval required.');
    const started = performance.now();
    const startedHr = hrtime.bigint();
    if (!Number.isFinite(started) || started < 0 || typeof startedHr !== 'bigint' || startedHr < 0n) fail('OpenAI advisory clock is invalid.');
    const deadline = started + review.timeoutMs;
    const deadlineHr = startedHr + BigInt(review.timeoutMs) * 1000000n;
    if (!Number.isFinite(deadline) || deadline <= started) fail('OpenAI advisory clock is invalid.');
    const controller = new AbortController();
    let lastClock = started, lastHr = startedHr;
    function checkDeadline() {
      if (!stillCurrent() || signal.aborted || controller.signal.aborted) fail('OpenAI advisory request stopped.');
      const now = performance.now(), nowHr = hrtime.bigint();
      if (!Number.isFinite(now) || now < lastClock || typeof nowHr !== 'bigint' || nowHr < lastHr) fail('OpenAI advisory clock is invalid.');
      lastClock = now;
      lastHr = nowHr;
      // A frozen performance clock or a stream that keeps the promise queue
      // busy cannot bypass the independent high-resolution elapsed deadline.
      if (now >= deadline || nowHr >= deadlineHr) { controller.abort(); fail('OpenAI advisory request timed out.'); }
      return Math.min(deadline - now, Number(deadlineHr - nowHr) / 1000000);
    }
    // Only read a named key from the caller's launch environment. Never implicitly access process.env.
    let key;
    try { checkDeadline(); key = readEnv(review.keyEnv); } catch { fail('OpenAI API key is unavailable.'); }
    if (signal?.aborted) fail('OpenAI advisory request cancelled.');
    checkDeadline();
    if (typeof key !== 'string' || !/^sk-(?!ant-|or-)[A-Za-z0-9_-]{12,500}(?![\s\S])/.test(key)) fail('OpenAI API key is unavailable.');
    if (containsSecret(payload, key)||containsSecret(body.messages.map(m=>m.content).join(''),key)) fail('Credentials may not be placed in advisory messages.');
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
      onAbort = () => reject(Error('OpenAI advisory request stopped or timed out; a server may still process it.'));
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    if (signal?.aborted) cancel();
    const request = async () => {
      checkDeadline();
      const res = await fetchImpl(ENDPOINT, { method: 'POST', body: payload, redirect: 'error', signal: controller.signal,
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', 'accept-encoding': 'identity' } });
      response = res;
      // Fetch implementations may ignore abort and deliver a body after our timeout.
      // Stop that late body even though the outer call has already returned.
      try { checkDeadline(); } catch (error) { cancelBody(); throw error; }
      if (res.status !== 200 || res.redirected || (res.url && res.url !== ENDPOINT) ||
          !/^application\/json(?:;|$)/i.test(res.headers?.get('content-type') || '')) fail('OpenAI did not return a successful JSON response.');
      const encoding = res.headers.get('content-encoding');
      if (encoding !== null && encoding.toLowerCase() !== 'identity') fail('OpenAI reply was unexpectedly compressed.');
      const length = res.headers.get('content-length');
      if (length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(+length) || +length > LIMIT.responseBytes)) fail('OpenAI reply is too large.');
      const declared = length === null ? null : +length;
      reader = res.body?.getReader();
      if (!reader) fail('OpenAI reply has no body.');
      let size = 0;
      const chunks = [];
      for (;;) {
        checkDeadline();
        const next = await reader.read();
        checkDeadline();
        if(!only(next,['done','value'])||!Object.hasOwn(next,'done')||typeof next.done!=='boolean')fail('OpenAI reply has invalid body fragment.');
        if(next.done){if(next.value!==undefined)fail('OpenAI reply has unexpected terminal payload.');break;}
        if(!Object.hasOwn(next,'value')||chunks.length>=LIMIT.responseChunks)fail('OpenAI reply exceeds its body limits.');
        const chunk=boundedChunk(next.value,Math.min(LIMIT.responseBytes-size,declared===null?LIMIT.responseBytes:declared-size));
        size+=chunk.byteLength;
        chunks.push(chunk);
      }
      if (declared !== null && declared !== size) fail('OpenAI reply length differs from its declaration.');
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
      const data = uniqueJson(raw);
      if (containsSecret(raw, key) || containsSecret(JSON.stringify(data), key)) fail('OpenAI reply may contain credentials.');
      checkDeadline();
      const result = projectedResponse(data, review, key);
      checkDeadline();
      return result;
    };
    try { const result=await Promise.race([aborted, request()]); checkDeadline(); return result; }
    catch {
      if (signal?.aborted) fail('OpenAI advisory request cancelled; a server may still process it.');
      if (controller.signal.aborted) fail('OpenAI advisory request timed out; a server may still process it.');
      // Do not expose errors, response bodies, URLs, or headers from transport/provider code.
      fail('OpenAI advisory request failed.');
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', cancel);
      controller.signal.removeEventListener('abort', onAbort);
      controller.abort();
      cancelBody();
    }
  }});
}
module.exports = { validateOpenAI, prepareOpenAI, ENDPOINT, LIMIT };
