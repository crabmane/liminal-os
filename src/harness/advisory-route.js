'use strict';
// Owner-reviewed one-use advisory routing, independent of tool-capable agents.
// Uses existing provider adapters; no new transport, provider registry or fallback.
const {randomUUID,createHash}=require('node:crypto');
const providers=require('./providers');
const {createGeminiAdvisory}=require('./gemini-advisory');
const {validateAnthropic,prepareAnthropic}=require('./anthropic-advisory');
const {validateOpenAI,prepareOpenAI}=require('./openai-advisory');
const {redact}=require('./tools');
const LIMITS=Object.freeze({messages:2,messageBytes:4096,inputBytes:8192,maxOutputTokens:256,timeoutMs:30000,outputBytes:1024});
const fail=()=>Error('Advisory route unavailable, not approved, or scope changed.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const array=(x,n)=>Array.isArray(x)&&Object.getPrototypeOf(x)===Array.prototype&&x.length===n&&Reflect.ownKeys(x).length===n+1&&Array.from({length:n},(_,i)=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,String(i))??{},'value')).every(Boolean);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const safe=(x,max)=>typeof x==='string'&&x.length<=max&&Buffer.byteLength(x,'utf8')<=max&&x.trim().length>0&&redact(x)===x&&!/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]|[\x00-\x08\x0b-\x1f\x7f-\x9f]/u.test(x)&&!/<\/?(?:think|thinking|analysis|reasoning)(?:[\s>]|$)/i.test(x);
const number=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
function profile(config){
 if(!config||typeof config!=='object')throw fail();
 const d=Object.getOwnPropertyDescriptor(config,'kind');if(!d||!Object.hasOwn(d,'value'))throw fail();
 if(d.value==='ollama'||d.value==='scripted')return freeze(providers.advisoryConfig(config));
 if(d.value==='anthropic-advisory')return freeze(validateAnthropic(config));
 if(d.value==='openai-advisory')return freeze(validateOpenAI(config));
 if(d.value==='gemini-advisory'&&exact(config,['kind','model','keyEnv'])){
   // Reuse the standalone adapter's exact inert constructor validation.
   createGeminiAdvisory({enabled:true,model:config.model,keyEnv:config.keyEnv});
   return freeze({kind:config.kind,model:config.model,keyEnv:config.keyEnv});
 }
 throw fail();
}
function normalize(kind,r,model,max){
 if(!r||typeof r!=='object'||!safe(r.text,Math.min(LIMITS.outputBytes,max*4))||!Array.isArray(r.toolCalls)||r.toolCalls.length!==0)throw fail();
 const u=r.usage;if(!u||typeof u!=='object')throw fail();
 const usage={source:'unknown',input:null,output:null,thinking:null,cached:null,cacheCreation:null,total:null};
 let finish;
 if(kind==='ollama'||kind==='scripted'){
   if(r.model!==(kind==='scripted'?'script':model)||!['reported','estimated-visible','unknown','scripted'].includes(u.kind))throw fail();
   usage.source=u.kind;usage.input=u.input;usage.output=u.output;finish=r.finish;
 }else if(kind==='gemini-advisory'){
   if(!['reported','unknown'].includes(u.source))throw fail();
   usage.source=u.source;usage.input=u.prompt;usage.output=u.output;usage.thinking=u.thinking;usage.cached=u.cached;usage.total=u.total;finish='stop';
 }else if(kind==='openai-advisory'){
   if(!['reported','unknown'].includes(u.source))throw fail();
   usage.source=u.source;usage.input=u.inputTokens;usage.output=u.outputTokens;usage.thinking=u.reasoningTokens;usage.cached=u.cacheReadInputTokens;usage.total=u.totalTokens;
   finish=r.stopReason==='stop'?'stop':r.stopReason==='length'?'length':null;
 }else{
   if(!['reported','unknown'].includes(u.source))throw fail();
   usage.source=u.source;usage.input=u.inputTokens;usage.output=u.outputTokens;usage.cached=u.cacheReadInputTokens;usage.cacheCreation=u.cacheCreationInputTokens;
   finish=r.stopReason==='end_turn'?'stop':r.stopReason==='max_tokens'?'length':null;
 }
 if(!['stop','length','unknown','scripted'].includes(finish)||Object.entries(usage).some(([k,v])=>k!=='source'&&v!==null&&!number(v,1000000000))||
    usage.output!==null&&usage.output>max)throw fail();
 if((usage.source==='reported'||usage.source==='unknown')&&[usage.input,usage.output,usage.thinking,usage.cached,usage.cacheCreation,usage.total].some(x=>x!==null)&&
    (usage.input===null||usage.output===null))usage.source='reported-partial';
 return freeze({providerKind:kind,model:kind==='scripted'?null:model,scripted:kind==='scripted',text:r.text,usage,finish,cost:'unknown'});
}
function prepareAdvisoryRoute(config,input,{currentScope,readEnv=name=>process.env[name],fetchImpl=globalThis.fetch}={}){
 if(typeof currentScope!=='function'||typeof readEnv!=='function'||typeof fetchImpl!=='function')throw fail();
 let route;
 try{route=profile(config);}catch{throw fail();}
 if(!exact(input,['scope','messages','maxOutputTokens','timeoutMs'])||!scopeOk(input.scope)||!array(input.messages,LIMITS.messages)||
   !number(input.maxOutputTokens,LIMITS.maxOutputTokens)||input.maxOutputTokens===0||!number(input.timeoutMs,LIMITS.timeoutMs)||input.timeoutMs===0)throw fail();
 // Copy bounded config/messages/scope before invoking any trusted callback.
 const scope={...input.scope},messages=input.messages.map((m,i)=>{
   if(!exact(m,['role','content'])||m.role!==(i===0?'system':'user')||!safe(m.content,LIMITS.messageBytes))throw fail();
   return {role:m.role,content:m.content};
 });
 if(Buffer.byteLength(JSON.stringify(messages),'utf8')>LIMITS.inputBytes)throw fail();
 const max=input.maxOutputTokens,timeout=input.timeoutMs,kind=route.kind,model=route.model??null,external=['gemini-advisory','anthropic-advisory','openai-advisory'].includes(kind);
 function actual(){try{return same(scope,currentScope());}catch{return false;}}
 if(!actual())throw fail();
 const review=freeze({providerKind:kind,model,scripted:kind==='scripted',external,requiresExternalApproval:external,
   messages:freeze(messages),maxOutputTokens:max,timeoutMs:timeout,cost:'unknown'});
 const fingerprint=createHash('sha256').update(JSON.stringify([randomUUID(),route,scope.organizationId,scope.worldId,review])).digest('hex');
 let consumed=false;
 async function run(approval,{signal}={}){
   if(consumed)throw fail();consumed=true;
   if(!exact(approval,['approved','approvedExternal','fingerprint'])||approval.approved!==true||
      approval.approvedExternal!==external||approval.fingerprint!==fingerprint||!(signal instanceof AbortSignal)||signal.aborted)throw fail();
   function check(){if(signal.aborted||!actual())throw fail();}
   function key(name){check();const result=readEnv(name);check();return result;}
   async function guardedFetch(url,options){
     check();const result=await fetchImpl(url,options);
     try{check();}catch{try{void result.body?.cancel().catch(()=>{});}catch{}throw fail();}
     return result;
   }
   try{
     check();let result;
     if(kind==='ollama'||kind==='scripted'){
       result=await providers.advisoryChat(route,{messages,maxOutputTokens:max,timeoutMs:timeout,signal});
     }else if(kind==='gemini-advisory'){
       const g=createGeminiAdvisory({enabled:true,model,keyEnv:route.keyEnv},{currentScope,readEnv:key,fetch:guardedFetch,timeoutMs:timeout});
       result=await g.run({approved:true,scope,messages,maxOutputTokens:max},{signal});
     }else if(kind==='openai-advisory'){
       const o=prepareOpenAI(route,{scope,messages,maxOutputTokens:max,timeoutMs:timeout},{currentScope,readEnv:key,fetchImpl:guardedFetch});
       result=await o.run({approved:true,approvedExternal:true,fingerprint:o.fingerprint},{signal});
     }else{
       const a=prepareAnthropic(route,messages,{maxTokens:max,timeoutMs:timeout});
       // Exact named getter invoked only by the already approved one-use
       // native adapter; no env object enumeration or direct secret transfer.
       const env=Object.create(null);
       Object.defineProperty(env,route.keyEnv,{get:()=>key(route.keyEnv)});
       result=await a.run({approved:true,fingerprint:a.fingerprint},{env,fetchImpl:guardedFetch,signal});
     }
     check();const projected=normalize(kind,result,model,max);check();return projected;
   }catch{throw fail();}
 }
 return Object.freeze({review,fingerprint,run});
}
module.exports={prepareAdvisoryRoute,LIMITS};
