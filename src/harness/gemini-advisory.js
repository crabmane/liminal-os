'use strict';
// Advisory-only standalone adapter. The registry/runtime does not invoke it.
// No discovery, tool calls, shell, retries, fallback or raw provider output.
const {reflectsCredential}=require('../core/credential-reflection');
const {performance}=require('node:perf_hooks');
const nativeElapsed=process.hrtime.bigint.bind(process.hrtime);
const ORIGIN='https://generativelanguage.googleapis.com';
const LIMITS=Object.freeze({messages:24,inputBytes:32768,responseBytes:65536,outputBytes:32768,outputTokens:4096,timeoutMs:30000,parts:32,chunks:1024});
const fail=()=>Error('Gemini advisory request was refused or could not complete.');
const plain=x=>!!x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,required,optional=[])=>plain(x)&&required.every(k=>Object.hasOwn(x,k))&&Reflect.ownKeys(x).every(k=>[...required,...optional].includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(x);
const ref=x=>!!x&&(typeof x==='object'||typeof x==='function');
const scopeOk=x=>exact(x,['organizationId','worldId','instance','owner'])&&id(x.organizationId)&&id(x.worldId)&&ref(x.instance)&&ref(x.owner);
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&a.organizationId===b.organizationId&&a.worldId===b.worldId&&a.instance===b.instance&&a.owner===b.owner;
const modelOk=x=>typeof x==='string'&&/^gemini-[a-z0-9][a-z0-9-]{0,62}$/.test(x);
const envOk=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(x);
const keyOk=x=>typeof x==='string'&&/^[A-Za-z0-9_.~-]{16,256}$/.test(x);
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const textOk=x=>typeof x==='string'&&x.length>0&&x.length<=LIMITS.inputBytes&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cs}\uFFFD]/u.test(x);
const FIXED='Return advisory text only. Do not request or attempt tool calls or external actions. Provide the answer or concise explanation, not private reasoning.';
// Conservative common reversible encodings, not arbitrary obfuscation.
// A valid key is already at least 16 ASCII characters; no tiny-key guesses.
function containsSecret(value,key){
 if(typeof value!=='string'||!keyOk(key))return false;
 if(value.length>LIMITS.responseBytes)return true;
 const b=Buffer.from(key),base64=b.toString('base64'),variants=[key,base64,base64.replace(/=+$/,''),b.toString('base64url')],hex=b.toString('hex');
 let candidate=value;
 for(let i=0;i<3;i++){
   if(reflectsCredential(candidate,key)||variants.some(v=>candidate.includes(v))||candidate.toLowerCase().includes(hex))return true;
   const next=candidate.replace(/%([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
     .replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
     .replace(/\\x([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
     .replace(/&#x([0-9a-f]{1,4});/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
     .replace(/&#([0-9]{1,5});/g,(_,d)=>String.fromCharCode(Number(d)));
   if(next===candidate)break;candidate=next;
 }
 return false;
}
function prepare(input){
 if(!exact(input,['approved','scope','messages','maxOutputTokens'])||input.approved!==true||!scopeOk(input.scope)||
    !Number.isSafeInteger(input.maxOutputTokens)||input.maxOutputTokens<1||input.maxOutputTokens>LIMITS.outputTokens||
    !Array.isArray(input.messages)||input.messages.length<1||input.messages.length>LIMITS.messages||Reflect.ownKeys(input.messages).length!==input.messages.length+1)throw fail();
 const scope={...input.scope},contents=[];let system=FIXED,bytes=Buffer.byteLength(FIXED);
 for(let i=0;i<input.messages.length;i++){
   const d=Object.getOwnPropertyDescriptor(input.messages,String(i)),m=d?.value;
   if(!d||!Object.hasOwn(d,'value')||!exact(m,['role','content'])||!textOk(m.content))throw fail();
   bytes+=Buffer.byteLength(m.content);if(bytes>LIMITS.inputBytes)throw fail();
   if(m.role==='system'&&i===0){system+='\n'+m.content;continue;}
   const role=m.role==='user'?'user':m.role==='assistant'?'model':null;
   if(!role||role===(contents.at(-1)?.role??'model'))throw fail();
   contents.push({role,parts:[{text:m.content}]});
 }
 if(contents.at(-1)?.role!=='user')throw fail();
 return {scope,maxOutputTokens:input.maxOutputTokens,body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents,generationConfig:{maxOutputTokens:input.maxOutputTokens}})};
}
function parseStrict(text){
 // JSON.parse validates syntax; the bounded lexical scan rejects duplicate
 // object keys (including escaped aliases) and excessive nesting.
 const v=JSON.parse(text),stack=[],scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;let match;
 while((match=scan.exec(text))){
   const s=match[0];
   if(s==='{'||s==='['){stack.push(s==='{'?new Set():null);if(stack.length>16)throw fail();}
   else if(s==='}'||s===']')stack.pop();
   else if(s[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(scan.lastIndex))){
     const name=JSON.parse(s),keys=stack.at(-1);if(keys.has(name))throw fail();keys.add(name);
   }
 }
 return v;
}
function usage(v,max){
 const names={prompt:'promptTokenCount',output:'candidatesTokenCount',thinking:'thoughtsTokenCount',cached:'cachedContentTokenCount',total:'totalTokenCount'};
 const out={source:'unknown',prompt:null,output:null,thinking:null,cached:null,total:null};
 if(v===undefined)return out;
 if(!plain(v))throw fail();
 for(const [k,field] of Object.entries(names))if(Object.hasOwn(v,field)){if(!count(v[field]))throw fail();out[k]=v[field];out.source='reported';}
 if(out.output!==null&&out.output>max||out.cached!==null&&out.prompt!==null&&out.cached>out.prompt||
    out.total!==null&&out.total<[out.prompt,out.output,out.thinking].filter(x=>x!==null).reduce((a,b)=>a+b,0))throw fail();
 if(Object.hasOwn(v,'toolUsePromptTokenCount')&&v.toolUsePromptTokenCount!==0)throw fail();
 return out;
}
function project(raw,key,max){
 if(containsSecret(raw,key))throw fail();const v=parseStrict(raw);
 if(!exact(v,['candidates'],['usageMetadata','modelVersion','responseId','promptFeedback','createTime'])||
   !Array.isArray(v.candidates)||v.candidates.length!==1||v.promptFeedback?.blockReason)throw fail();
 const c=v.candidates[0];
 if(!exact(c,['content','finishReason'],['index','safetyRatings','citationMetadata','avgLogprobs','logprobsResult','tokenCount','finishMessage'])||
   c.finishReason!=='STOP'||(c.index!==undefined&&c.index!==0)||(c.tokenCount!==undefined&&(!count(c.tokenCount)||c.tokenCount>max))||!exact(c.content,['role','parts'])||c.content.role!=='model'||
   !Array.isArray(c.content.parts)||c.content.parts.length<1||c.content.parts.length>LIMITS.parts)throw fail();
 const output=[];
 for(const p of c.content.parts){
   if(!exact(p,['text'],['thought','thoughtSignature'])||!textOk(p.text)||
      (Object.hasOwn(p,'thought')&&typeof p.thought!=='boolean')||
      (Object.hasOwn(p,'thoughtSignature')&&(typeof p.thoughtSignature!=='string'||p.thoughtSignature.length>LIMITS.responseBytes)))throw fail();
   if(containsSecret(p.text,key))throw fail();
   if(p.thought!==true)output.push(p.text);
 }
 const text=output.join('');if(!text.trim()||Buffer.byteLength(text)>LIMITS.outputBytes||containsSecret(text,key))throw fail();
 return {text,toolCalls:[],usage:usage(v.usageMetadata,max)};
}
function createGeminiAdvisory(config={enabled:false},{currentScope=()=>null,readEnv=name=>process.env[name],fetch:transport=globalThis.fetch,timeoutMs=LIMITS.timeoutMs,elapsedNow=()=>performance.now()}={}){
 if(!(exact(config,['enabled'])&&config.enabled===false)&&!(exact(config,['enabled','model','keyEnv'])&&config.enabled===true&&modelOk(config.model)&&envOk(config.keyEnv)))throw fail();
 if([currentScope,readEnv,transport,elapsedNow].some(x=>typeof x!=='function')||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>LIMITS.timeoutMs)throw fail();
 const enabled=config.enabled,model=config.model,keyEnv=config.keyEnv;
 let busy=false;
 function actual(expected){try{return same(expected,currentScope());}catch{return false;}}
 async function run(input,{signal}={}){
   if(!enabled||busy||signal?.aborted)throw fail();
   let started,last,realStarted,realLast;
   function clock(){
     let t,real;try{t=elapsedNow();real=nativeElapsed();}catch{throw fail();}
     if(typeof real!=='bigint'||real<0n||realLast!==undefined&&real<realLast)throw fail();
     if(realStarted===undefined)realStarted=real;realLast=real;
     if(real-realStarted>=BigInt(timeoutMs)*1000000n)throw fail();
     if(!Number.isFinite(t)||t<0||t>Number.MAX_SAFE_INTEGER||last!==undefined&&t<last)throw fail();
     if(started===undefined)started=t;
     last=t;if(t-started>=timeoutMs)throw fail();
   }
   clock();const request=prepare(input);clock();busy=true;let key,reader=null,response=null,timer,abortListener;
   const ctrl=new AbortController();let cancelled=false,rejectAbort;
   const aborted=new Promise((_,reject)=>{rejectAbort=reject;});
   // Always settle the cancellation promise, even if rejected before race.
   aborted.catch(()=>{});
   function cancel(){if(cancelled)return;cancelled=true;ctrl.abort();if(reader)try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{};rejectAbort(fail());}
   function check(){clock();if(cancelled||signal?.aborted||!actual(request.scope))throw fail();clock();}
   try{
     check();key=readEnv(keyEnv);check();
     if(!keyOk(key))throw fail();
     const url=ORIGIN+'/v1beta/models/'+model+':generateContent';
     const body=JSON.parse(request.body),texts=[body.systemInstruction.parts[0].text,...body.contents.map(c=>c.parts[0].text)];
     if(containsSecret(url,key)||containsSecret(request.body,key)||texts.some(t=>containsSecret(t,key))||containsSecret(texts.join(''),key))throw fail();
     abortListener=cancel;signal?.addEventListener('abort',abortListener,{once:true});if(signal?.aborted)cancel();
     clock();timer=setTimeout(cancel,Math.max(1,Math.ceil(Math.min(timeoutMs-(last-started),timeoutMs-Number(realLast-realStarted)/1e6))));
     const operation=(async()=>{
       check();
       response=await transport(url,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:request.body,signal:ctrl.signal});
       if(cancelled){try{void response.body?.cancel().catch(()=>{});}catch{}throw fail();}
       check();if(!response||response.status!==200||response.redirected!==false||response.url!==url||
         !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers?.get('content-type')??'')||typeof response.body?.getReader!=='function')throw fail();
       const len=response.headers.get('content-length');if(len!==null&&(!/^[1-9]\d{0,5}$/.test(len)||Number(len)>LIMITS.responseBytes))throw fail();
       reader=response.body.getReader();const bytes=new Uint8Array(LIMITS.responseBytes);let used=0,chunks=0;
       while(true){check();const part=await reader.read();check();if(!part||typeof part.done!=='boolean')throw fail();if(part.done){if(part.value!==undefined)throw fail();break;}
         if(++chunks>LIMITS.chunks||!(part.value instanceof Uint8Array)||part.value.byteLength===0||part.value.byteLength>bytes.length-used)throw fail();bytes.set(part.value,used);used+=part.value.byteLength;}
       if(!used)throw fail();
       const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,used));const answer=project(raw,key,request.maxOutputTokens);check();return answer;
     })();
     const answer=await Promise.race([operation,aborted]);check();return answer;
   }catch{throw fail();}
   finally{clearTimeout(timer);signal?.removeEventListener('abort',abortListener);cancel();if(response&&!reader)try{void response.body?.cancel().catch(()=>{});}catch{};key=null;busy=false;}
 }
 return Object.freeze({run});
}
module.exports={createGeminiAdvisory,ORIGIN,LIMITS};
