'use strict';
// Trusted native-only one-shot client. No arbitrary MCP endpoint/arguments,
// shell, environment forwarding, runtime startup or model execution.
const {spawn}=require('node:child_process'),path=require('node:path'),{randomUUID}=require('node:crypto'),{isDeepStrictEqual,types}=require('node:util');
const {organizationResourceUsageScope}=require('./organization-census');
const {parseStrict,VERSION,TOOL}=require('./mcp-resource-usage');
const {MAX_STEPS}=require('../harness/model-usage');
const server=path.resolve(__dirname,'..','..','scripts','mcp-receipts.js');
const MODE='--organization-resource-usage',LIMIT=32768,FRAGMENTS=4096,TIMEOUT=3500;
const elapsed=process.hrtime.bigint.bind(process.hrtime);
const fail=()=>Error('Bundled resource MCP measurement is unavailable or stopped.');
const exact=(x,keys)=>!!x&&typeof x==='object'&&!types.isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x))&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const id=x=>typeof x==='string'&&(x==='legacy'||/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x));
const scopeKeys=['base','organizationId','worldId','instance','owner'];
const scopeOk=s=>exact(s,scopeKeys)&&typeof s.base==='string'&&path.isAbsolute(s.base)&&id(s.organizationId)&&typeof s.worldId==='string'&&s.worldId.length>0&&s.worldId.length<=128&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s.worldId)&&!!s.instance&&!!s.owner;
const same=(a,b)=>scopeOk(a)&&scopeOk(b)&&scopeKeys.every(k=>a[k]===b[k]);
const count=n=>Number.isSafeInteger(n)&&n>=0&&!Object.is(n,-0);
function decode(raw){
  const parsed=parseStrict(raw);
  // Bundled server serializes canonical JSON. Refuse ambiguous numeric
  // rounding, whitespace, alternate escapes, and noncanonical inner text.
  if(!Buffer.from(JSON.stringify(parsed),'utf8').equals(raw))throw fail();
  return parsed;
}
function project(value){
  const keys=['format','edition','scope','reported','estimated','scriptedSteps','unknownSteps','omittedModelSteps','inspectedSteps','olderHistoryOmitted','apiCost'];
  if(!exact(value,keys)||value.format!=='liminal-organization-resource-usage/1'||value.edition!=='electron'||value.scope!=='selected-original-world'||value.apiCost!==null||typeof value.olderHistoryOmitted!=='boolean')throw fail();
  for(const x of [value.reported,value.estimated]){
    if(!exact(x,['steps','tokensIn','tokensOut'])||![x.steps,x.tokensIn,x.tokensOut].every(count)||x.steps>MAX_STEPS||(!x.steps&&(x.tokensIn||x.tokensOut)))throw fail();
  }
  const parts=[value.scriptedSteps,value.unknownSteps,value.omittedModelSteps,value.reported.steps,value.estimated.steps];
  if(!count(value.inspectedSteps)||value.inspectedSteps>MAX_STEPS||parts.some(n=>!count(n)||n>MAX_STEPS)||parts.reduce((a,b)=>a+b,0)!==value.inspectedSteps||
     (value.olderHistoryOmitted&&value.inspectedSteps!==MAX_STEPS))throw fail();
  return {format:value.format,edition:value.edition,scope:value.scope,reported:{...value.reported},estimated:{...value.estimated},
    scriptedSteps:value.scriptedSteps,unknownSteps:value.unknownSteps,omittedModelSteps:value.omittedModelSteps,inspectedSteps:value.inspectedSteps,olderHistoryOmitted:value.olderHistoryOmitted,apiCost:null};
}
function prepareResourceUsageClient({scope,canProceed,spawnImpl=spawn}={}){
  if([scope,canProceed,spawnImpl].some(f=>typeof f!=='function'))throw fail();
  let selected,validate;
  function sample(check){
    if(!check())return null;
    const s=scope();
    return check()&&scopeOk(s)?s:null;
  }
  function current(check=()=>true){
    try{
      if(!check())return null;
      const permitted=canProceed();
      // Permission is a trusted callback, not an atomic snapshot: it may
      // synchronously replace the owner/session or revoke the current world.
      return check()&&permitted===true?sample(check):null;
    }catch{return null;}
  }
  try{const s=current();if(!s)throw fail();selected=Object.freeze({...s});validate=organizationResourceUsageScope(selected.base,selected.organizationId);}catch{throw fail();}
  const valid=(check=()=>true)=>{
    try{
      if(!check()||!same(selected,current(check))||!check())return false;
      const identity=validate();
      // Re-sample authority after both permission and identity callbacks,
      // not before them. Finite two-sample check, no speculative retries.
      return check()&&identity===true&&same(selected,sample(check))&&check();
    }catch{return false;}
  };
  if(!valid())throw fail();
  const fingerprint=randomUUID(),expires=elapsed()+30000000000n;
  let used=false;
  const review=Object.freeze({organizationId:selected.organizationId,worldId:selected.worldId,scope:'selected-original-world',tool:TOOL.name,timeoutMs:TIMEOUT});
  async function run(approval,{signal}={}){
    if(used)throw fail();used=true;
    // Count approval validation and all synchronous scope/identity callbacks
    // inside the native deadline; they can block or synchronously abort.
    const deadline=elapsed()+BigInt(TIMEOUT)*1000000n;
    const timely=()=>!signal?.aborted&&elapsed()<deadline&&elapsed()<expires;
    if(!exact(approval,['approved','approvedLocalResourceMcp','fingerprint'])||approval.approved!==true||approval.approvedLocalResourceMcp!==true||approval.fingerprint!==fingerprint||
      !timely()||!valid(timely)||!timely())throw fail();
    return new Promise((resolve,reject)=>{
      let child,state=1,bytes=0,fragments=0,buffer=Buffer.alloc(0),result=null,failed=false,closed=false,force;
      const active=()=>!failed&&!closed&&timely();
      const live=()=>active()&&valid(active)&&active();
      let timer;
      function stop(){
        if(closed||failed)return;
        failed=true;result=null;buffer=Buffer.alloc(0);
        // No result on cancellation, malformed output, EOF, scope loss or timeout.
        child?.stdin?.destroy();
        try{child?.kill();}catch{}
        force=setTimeout(()=>{if(!closed)try{child?.kill('SIGKILL');}catch{}},250);force.unref();
      }
      function finalize(code,exitSignal){
        if(closed)return;
        // Validate scope and native elapsed deadline again after actual close.
        const ok=live()&&code===0&&exitSignal===null&&state===4&&buffer.length===0&&result!==null&&active();
        closed=true;clearTimeout(timer);clearTimeout(force);signal?.removeEventListener('abort',stop);
        if(ok&&timely())resolve(result);else reject(fail());
      }
      function send(msg){
        const wire=JSON.stringify({jsonrpc:'2.0',...msg})+'\n';
        if(!live()||!active()||!child.stdin.write(wire))throw fail();
      }
      function handle(raw){
        if(!live())throw fail();
        const r=decode(raw);
        if(!exact(r,['jsonrpc','id','result'])||r.jsonrpc!=='2.0'||r.id!==state)throw fail();
        const v=r.result;
        if(state===1){
          if(!isDeepStrictEqual(v,{protocolVersion:VERSION,capabilities:{tools:{}},serverInfo:{name:'liminal-organization-resource-usage',version:'0.1.0'}}))throw fail();
          state=2;send({method:'notifications/initialized'});send({id:2,method:'tools/list'});
        }else if(state===2){
          if(!isDeepStrictEqual(v,{tools:[TOOL]}))throw fail();
          state=3;send({id:3,method:'tools/call',params:{name:TOOL.name,arguments:{}}});
        }else if(state===3){
          if(!exact(v,['content'])||!Array.isArray(v.content)||v.content.length!==1||!exact(v.content[0],['type','text'])||
             v.content[0].type!=='text'||typeof v.content[0].text!=='string')throw fail();
          const projected=project(decode(Buffer.from(v.content[0].text,'utf8')));
          if(!live()||!active())throw fail();
          result=projected;state=4;child.stdin.end();
        }else throw fail();
      }
      try{
        if(!live())throw fail();
        // Same fixed bundled script + minimal Electron Run-As-Node spawn
        // architecture as mcpEvidence. No caller-supplied path/command/env.
        const env=process.platform==='win32'&&process.env.SystemRoot?{SystemRoot:process.env.SystemRoot}:{};
        if(process.versions.electron)env.ELECTRON_RUN_AS_NODE='1';
        if(!active())throw fail();
        child=spawnImpl(process.execPath,[server,MODE,selected.base,selected.organizationId],{shell:false,windowsHide:true,env,stdio:['pipe','pipe','ignore']});
        child.once('close',finalize);
        child.on('error',stop);
        child.stdin.on('error',stop);child.stdout.on('error',stop);
        child.stdout.on('data',chunk=>{
          if(failed||closed)return;
          try{
            if(!live()||!Buffer.isBuffer(chunk)||++fragments>FRAGMENTS||(bytes+=chunk.length)>LIMIT)throw fail();
            buffer=Buffer.concat([buffer,chunk]);
            let at;while((at=buffer.indexOf(10))>=0){const raw=buffer.subarray(0,at);buffer=buffer.subarray(at+1);handle(raw);}
            if(state===4&&buffer.length)throw fail();
          }catch{stop();}
        });
        signal?.addEventListener('abort',stop,{once:true});
        const end=deadline<expires?deadline:expires;
        timer=setTimeout(stop,Math.max(0,Math.ceil(Number(end-elapsed())/1000000)));
        send({id:1,method:'initialize',params:{protocolVersion:VERSION,capabilities:{},clientInfo:{name:'liminal-desktop',version:'0.3.1'}}});
      }catch{if(child)stop();else reject(fail());}
    });
  }
  return Object.freeze({review,fingerprint,run});
}
module.exports={prepareResourceUsageClient,projectResourceUsage:project};
