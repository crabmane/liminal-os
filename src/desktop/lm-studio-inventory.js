'use strict';
// Fixed LM Studio REST v1 projection: counts only, never a model name,
// identifier, capability, path, description, instance configuration or raw body.
const LIMIT=Object.freeze({bytes:262144,models:128,instances:256,depth:12,fragments:512});
const fail=()=>Error('Local LM Studio inventory unavailable or stopped.');
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[null,Object.prototype].includes(Object.getPrototypeOf(x));
const shape=(x,required,optional=[])=>plain(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const str=(x,max=1024)=>typeof x==='string'&&x.length>0&&Buffer.byteLength(x)<=max&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const whole=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max&&!Object.is(x,-0);
const nullable=(x,valid)=>x===null||valid(x);
const bool=x=>typeof x==='boolean';
const opt=(o,k,check)=>!Object.hasOwn(o,k)||check(o[k]);
const TYPES=Object.freeze(['llm','embedding','decision']);
const OPTIONS=Object.freeze(['off','on','low','medium','high']);
function uniqueJson(text){
 const value=JSON.parse(text),stack=[],scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g,colon=/\s*:/y;
 let m;
 while((m=scan.exec(text))){
  const t=m[0];
  if(t==='{'||t==='['){stack.push(t==='{'?new Set():null);if(stack.length>LIMIT.depth)throw fail();}
  else if(t==='}'||t===']')stack.pop();
  else if(t[0]==='"'&&stack.at(-1) instanceof Set){
   colon.lastIndex=scan.lastIndex;
   if(colon.test(text)){const k=JSON.parse(t),keys=stack.at(-1);if(keys.has(k))throw fail();keys.add(k);}
  }
 }
 return value;
}
const list=(x,max,check)=>Array.isArray(x)&&x.length<=max&&x.every(check);
function reasoning(x){
 return shape(x,['allowed_options','default'])&&list(x.allowed_options,OPTIONS.length,v=>OPTIONS.includes(v))&&
  new Set(x.allowed_options).size===x.allowed_options.length&&x.allowed_options.includes(x.default);
}
function capability(x){
 return shape(x,['vision','trained_for_tool_use'],['reasoning'])&&bool(x.vision)&&bool(x.trained_for_tool_use)&&opt(x,'reasoning',reasoning);
}
function config(x,type){
 // The REST v1 reference explicitly omits these options for embeddings;
 // other types can omit them as well. Keep documented optionality.
 return shape(x,['context_length'],type==='embedding'?[]:['eval_batch_size','parallel','flash_attention','num_experts','offload_kv_cache_to_gpu'])&&
  whole(x.context_length,1)&&opt(x,'eval_batch_size',v=>whole(v,1))&&opt(x,'parallel',v=>whole(v,1))&&
  opt(x,'num_experts',v=>whole(v))&&opt(x,'flash_attention',bool)&&opt(x,'offload_kv_cache_to_gpu',bool);
}
const required=['type','publisher','key','display_name','quantization','size_bytes','params_string','loaded_instances','max_context_length','format'];
const variantFields=['variants','selected_variant'];
const optional=Object.freeze({
 llm:Object.freeze(['architecture','capabilities','description',...variantFields]),
 embedding:Object.freeze([...variantFields]),
 decision:Object.freeze(['architecture','decision_type','has_vision_adapter',...variantFields])
});
function parseLmStudioInventory(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>LIMIT.bytes)throw fail();
 const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 if(raw.charCodeAt(0)===0xfeff)throw fail();
 const data=uniqueJson(raw);
 if(!shape(data,['models'])||!Array.isArray(data.models)||data.models.length>LIMIT.models)throw fail();
 const keys=new Set(),ids=new Set(),types={llm:0,embedding:0,decision:0};
 let loadedModels=0,loadedInstances=0;
 for(const r of data.models){
  if(!plain(r)||!TYPES.includes(r.type)||!shape(r,required,optional[r.type])||!str(r.publisher)||!str(r.key)||keys.has(r.key)||!str(r.display_name)||
    !nullable(r.quantization,q=>shape(q,['name','bits_per_weight'])&&nullable(q.name,str)&&nullable(q.bits_per_weight,n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=64))||
    !whole(r.size_bytes)||!nullable(r.params_string,str)||!(whole(r.max_context_length,1)||(r.type==='decision'&&r.max_context_length===null))||![null,'gguf','mlx'].includes(r.format)||
    !opt(r,'architecture',v=>nullable(v,str))||!opt(r,'capabilities',capability)||!opt(r,'decision_type',str)||!opt(r,'has_vision_adapter',bool)||
    !opt(r,'description',v=>nullable(v,s=>typeof s==='string'&&Buffer.byteLength(s)<=4096))||
    Object.hasOwn(r,'variants')!==Object.hasOwn(r,'selected_variant')||
    !opt(r,'variants',v=>list(v,64,s=>str(s))&&new Set(v).size===v.length)||
    !opt(r,'selected_variant',v=>str(v)&&Array.isArray(r.variants)&&r.variants.includes(v))||
    !Array.isArray(r.loaded_instances)||r.loaded_instances.length>LIMIT.instances-loadedInstances)throw fail();
  keys.add(r.key);types[r.type]++;
  if(r.loaded_instances.length)loadedModels++;
  for(const instance of r.loaded_instances){
   if(!shape(instance,['id','config'])||!str(instance.id)||ids.has(instance.id)||!config(instance.config,r.type))throw fail();
   ids.add(instance.id);loadedInstances++;
  }
 }
 return Object.freeze({total:data.models.length,types:Object.freeze(types),loadedModels,loadedInstances});
}
module.exports={parseLmStudioInventory,LIMIT};
