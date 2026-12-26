'use strict';
// Separate resource-only initialized stdio session. No process/network/file
// operations are reachable from protocol arguments.
const VERSION='2025-11-25',LIMIT=32768;
const TOOL=Object.freeze({name:'organization_resource_usage',description:'Read aggregate recorded model-step token usage counts in the explicitly selected original world. No model, provider or employee identities, private content, billing or authority.',
  inputSchema:{type:'object',properties:{},additionalProperties:false}});
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const idOk=x=>typeof x==='string'&&x.length<=128&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x)||Number.isSafeInteger(x);
function resourceSession(read){
  let initialized=false,ready=false;
  return req=>{
    const id=idOk(req?.id)?req.id:null;
    const fail=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}}),ok=result=>({jsonrpc:'2.0',id,result});
    if(!obj(req)||req.jsonrpc!=='2.0'||typeof req.method!=='string'||Object.keys(req).some(k=>!['jsonrpc','id','method','params'].includes(k))||(Object.hasOwn(req,'id')&&!idOk(req.id)))
      return fail(-32600,'Invalid JSON-RPC request');
    if(!Object.hasOwn(req,'id')){
      if(initialized&&req.method==='notifications/initialized'&&(req.params===undefined||exact(req.params,[])))ready=true;
      return null;
    }
    if(req.method==='initialize'){
      if(initialized||!exact(req.params,['protocolVersion','capabilities','clientInfo'])||typeof req.params.protocolVersion!=='string'||!obj(req.params.capabilities)||!obj(req.params.clientInfo))return fail(-32602,'Expected a new initialize request');
      initialized=true;return ok({protocolVersion:VERSION,capabilities:{tools:{}},serverInfo:{name:'liminal-organization-resource-usage',version:'0.1.0'}});
    }
    if(req.method==='ping'&&(req.params===undefined||exact(req.params,[])))return ok({});
    if(!ready)return fail(-32002,'Initialize the session first');
    if(req.method==='tools/list')return req.params===undefined||exact(req.params,[])?ok({tools:[TOOL]}):fail(-32602,'Tool list arguments not allowed');
    if(req.method!=='tools/call')return fail(-32601,'Unknown method');
    if(!(exact(req.params,['name'])||exact(req.params,['name','arguments']))||req.params.name!==TOOL.name||
       (Object.hasOwn(req.params,'arguments')&&!exact(req.params.arguments,[])))return fail(-32602,'Tool or arguments not allowed');
    try{return ok({content:[{type:'text',text:JSON.stringify(read())}]});}
    catch{return fail(-32603,'Selected organization resource usage is unavailable; reopen an explicitly approved scope.');}
  };
}
// Bounded UTF-8 LF framing, no ambiguous duplicate fields or deeply nested
// JSON. Kept separate from older receipt/census/operations protocol paths.
function parseStrict(raw){
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);if(text.charCodeAt(0)===0xfeff)throw Error();
  const value=JSON.parse(text),stack=[],scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g,colon=/\s*:/y;
  let item;while((item=scan.exec(text))){
    const t=item[0];
    if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>32)throw Error();}
    else if(t==='}'||t===']')stack.pop();
    else if(t[0]==='"'&&stack.at(-1) instanceof Set){colon.lastIndex=scan.lastIndex;if(colon.test(text)){const name=JSON.parse(t),keys=stack.at(-1);if(keys.has(name))throw Error();keys.add(name);}}
  }
  return value;
}
function serveResourceUsage(read){
  const route=resourceSession(read);let pending=[],length=0,discard=false,closed=false;
  // One bounded reply can cross the stream high-water mark. Never continue
  // processing requests (including the rest of this already-read chunk) once
  // the owning client stops consuming output. Close the grant fail-closed.
  function closeBlocked(){
    if(closed)return;
    closed=true;pending=[];length=0;
    process.exitCode=1;
    process.stdin.pause();process.stdin.destroy();
    process.stdout.end();
    // Do not let an unresponsive pipe hold the subprocess indefinitely.
    setTimeout(()=>process.exit(1),1000).unref();
  }
  process.stdout.on('error',closeBlocked);
  process.stdin.on('data',chunk=>{
    if(closed)return;
    let start=0;
    while(start<chunk.length){
      const end=chunk.indexOf(10,start),stop=end<0?chunk.length:end,part=chunk.subarray(start,stop);
      if(!discard){if(length+part.length>LIMIT){discard=true;pending=[];length=0;}else{pending.push(Buffer.from(part));length+=part.length;}}
      if(end<0)break;
      let out;
      if(discard)out={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Message exceeds limit'}};
      else{try{out=route(parseStrict(Buffer.concat(pending,length)));}catch{out={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}};}}
      if(out&&!process.stdout.write(JSON.stringify(out)+'\n')){closeBlocked();return;}
      pending=[];length=0;discard=false;start=end+1;
    }
  });
}
module.exports={serveResourceUsage,resourceSession,parseStrict,VERSION,TOOL};
