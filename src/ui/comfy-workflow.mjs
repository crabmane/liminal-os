// A deliberately narrow, offline API-format graph inspector. Never executes,
// imports, resolves dependencies or returns user-controlled widget values.
export const COMFY_LIMIT=Object.freeze({bytes:131072,nodes:128,inputs:64,links:512,depth:8,values:20000,string:8192,id:9,output:255});
const fail=()=>Error('Unsupported or invalid bounded ComfyUI API-format graph.');
// Familiar names from the official API-format example, not an installed-node
// registry and not a guarantee that any class or output exists or is runnable.
const familiar=new Set(['CheckpointLoaderSimple','EmptyLatentImage','CLIPTextEncode','KSampler','VAEDecode','SaveImage']);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const owns=(v,k)=>Object.hasOwn(v,k);
const fields=(v,required,optional=[])=>record(v)&&required.every(k=>owns(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const idPattern=/^(?:0|[1-9][0-9]{0,8})$/;
function plain(s,max){return typeof s==='string'&&s.length<=max&&!/[\p{Cs}\p{Cf}\u0000]/u.test(s);}
function strict(raw){
 if(typeof raw!=='string'||!raw.length||raw.length>COMFY_LIMIT.bytes||new TextEncoder().encode(raw).byteLength>COMFY_LIMIT.bytes||raw.charCodeAt(0)===0xfeff||/\p{Cs}/u.test(raw))throw fail();
 // Scan bounded lexical structure first, including escape-equivalent keys.
 // JSON.parse subsequently checks the entire syntax; no reviver/evaluation.
 const stack=[],scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g,colon=/\s*:/y;
 let m,count=0;
 while((m=scan.exec(raw))){
  if(++count>COMFY_LIMIT.values)throw fail();
  const t=m[0];
  if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>COMFY_LIMIT.depth)throw fail();}
  else if(t==='}'||t===']'){if(!stack.length)throw fail();stack.pop();}
  else if(t[0]==='"'&&stack.at(-1) instanceof Set){colon.lastIndex=scan.lastIndex;if(colon.test(raw)){const k=JSON.parse(t),seen=stack.at(-1);if(seen.has(k)||['__proto__','constructor','prototype'].includes(k))throw fail();seen.add(k);}}
 }
 if(stack.length)throw fail();
 return JSON.parse(raw);
}
export function inspectComfyWorkflow(raw){
 let value;try{value=strict(raw);}catch{throw fail();}
 if(!record(value))throw fail();
 const keys=Object.keys(value);
 if(!keys.length||keys.length>COMFY_LIMIT.nodes||keys.some(k=>!idPattern.test(k)))throw fail();
 const ids=new Set(keys),nodes=[],links=[],incoming=new Map(keys.map(k=>[k,0])),outgoing=new Map(keys.map(k=>[k,[]]));
 for(const id of keys){
  const n=value[id];
  if(!fields(n,['class_type','inputs'],['_meta'])||!plain(n.class_type,128)||!n.class_type.trim()||!record(n.inputs)||Object.keys(n.inputs).length>COMFY_LIMIT.inputs)throw fail();
  if(owns(n,'_meta')&&(!fields(n._meta,[],['title'])||owns(n._meta,'title')&&!plain(n._meta.title,512)))throw fail();
  let literalCount=0,linkCount=0;
  for(const [name,v] of Object.entries(n.inputs)){
   if(!plain(name,128)||!name.trim())throw fail();
   if(Array.isArray(v)){
    if(v.length!==2||typeof v[0]!=='string'||!ids.has(v[0])||v[0]===id||!Number.isSafeInteger(v[1])||v[1]<0||v[1]>COMFY_LIMIT.output||Object.is(v[1],-0)||links.length>=COMFY_LIMIT.links)throw fail();
    links.push({source:v[0],output:v[1],target:id});linkCount++;
    incoming.set(id,incoming.get(id)+1);outgoing.get(v[0]).push(id);
   }else {
    if(!(typeof v==='string'&&plain(v,COMFY_LIMIT.string)||typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER||typeof v==='boolean'||v===null))throw fail();
    literalCount++;
   }
  }
  nodes.push({id,className:familiar.has(n.class_type)?n.class_type:null,literalCount,linkCount});
 }
 const ready=keys.filter(k=>incoming.get(k)===0);let visited=0;
 while(ready.length){const k=ready.pop();visited++;for(const target of outgoing.get(k)){const remain=incoming.get(target)-1;incoming.set(target,remain);if(remain===0)ready.push(target);}}
 if(visited!==keys.length)throw fail();
 return {nodeCount:nodes.length,linkCount:links.length,unrecognizedCount:nodes.filter(n=>n.className===null).length,nodes,links};
}
