'use strict';
/**
 * In-memory activity receipts, not a raw shell transcript. Arbitrary command
 * arguments cannot be reliably scrubbed: retain only a fixed, allowlisted
 * family label (or a fixed exact operation label) and never the original text.
 * Caller-supplied session identifiers are deliberately not retained.
 */
const {types}=require('node:util');
const MAX_COMMAND=8192, MAX_SESSION=128, MAX_QUERY=128, MAX_ENTRIES=10000;
const FAMILIES=Object.freeze(['npm','node','git','python','python3','godot','docker','ffmpeg','blender']);
const WITHHELD='[command withheld]';
function reqStr(v,f,max){
  if(typeof v!=='string'||v.length>max||v.trim()==='')throw new TypeError(`${f} must be a non-empty bounded string`);
  return v;
}
// Fixed labels are constants, never substrings copied from an input command.
function redact(text){
  const command=reqStr(text,'record: command',MAX_COMMAND);
  if(command==='npm test')return 'npm test';
  if(command==='git status')return 'git status';
  if(/[\x00-\x08\x0a-\x1f\x7f]/.test(command))return WITHHELD;
  for(const family of FAMILIES){
    if(command===family||command.startsWith(family+' ')||command.startsWith(family+'\t'))
      return family+' [arguments withheld]';
  }
  return WITHHELD;
}
// Data-only local boundary: no coercion, accessors, proxies or unrelated fields.
function read(value,fields){
  if(!value||typeof value!=='object'||types.isProxy(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))
    throw new TypeError('Expected a plain data object');
  const descriptors=Object.getOwnPropertyDescriptors(value), result=Object.create(null);
  for(const key of Reflect.ownKeys(descriptors)){
    if(!fields.includes(key)||!Object.hasOwn(descriptors[key],'value'))throw new TypeError('Expected bounded data fields');
    result[key]=descriptors[key].value;
  }
  return result;
}
function createBlackBox(options={}){
  const config=read(options,['maxEntries']);
  const cap=config.maxEntries===undefined?1000:config.maxEntries;
  if(!Number.isSafeInteger(cap)||cap<=0||cap>MAX_ENTRIES)throw new TypeError('maxEntries must be a positive bounded integer');
  const entries=[]; let seq=0; let dropped=0;
  function record(input={}){
    const data=read(input,['command','exitCode','session','at']);
    const command=redact(data.command);
    const exitCode=data.exitCode===undefined?null:data.exitCode;
    if(exitCode!==null&&!Number.isSafeInteger(exitCode))throw new TypeError('record: exitCode must be an integer or null (unknown)');
    const session=data.session;
    if(session!==undefined&&session!==null&&(typeof session!=='string'||session.length>MAX_SESSION))
      throw new TypeError('record: session must be a bounded string or null');
    const at=data.at===undefined?null:data.at;
    if(at!==null&&(typeof at!=='number'||!Number.isFinite(at)))throw new TypeError('record: at must be finite or null (unknown)');
    const e={id:++seq,command,exitCode,
      outcome:exitCode===null?'unknown':exitCode===0?'success':'failure',session:null,at};
    entries.push(e);
    while(entries.length>cap){entries.shift();dropped++;}
    return {...e};
  }
  function search(query){
    const q=reqStr(query,'search: query',MAX_QUERY).toLowerCase();
    return entries.filter(e=>e.command.toLowerCase().includes(q)).map(e=>({...e}));
  }
  function summary(){
    return {total:entries.length,dropped,
      success:entries.filter(e=>e.outcome==='success').length,
      failure:entries.filter(e=>e.outcome==='failure').length,
      unknown:entries.filter(e=>e.outcome==='unknown').length};
  }
  return {record,search,summary,redact};
}
module.exports={createBlackBox,redact};
