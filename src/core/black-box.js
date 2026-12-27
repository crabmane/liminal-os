'use strict';
/**
 * The Black Box — searchable shell/agent-session history with exit codes.
 * Honest-state rules: a command with no recorded exit code is 'unknown',
 * never success; secret-shaped text is redacted before storage and the
 * original is never retained; timestamps come only from injected clocks.
 */
const SECRET_RE=/\b(api[_-]?key|token|secret|password|passwd|authorization)\b\s*[:=]\s*\S+/gi;
const BEARER_RE=/\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
function redact(text){return String(text).replace(SECRET_RE,'$1=[redacted]').replace(BEARER_RE,'Bearer [redacted]');}
function reqStr(v,f){if(typeof v!=='string'||v.trim()==='')throw new TypeError(`${f} must be a non-empty string`);return v;}
function createBlackBox(options={}){
  const cap=options.maxEntries===undefined?1000:options.maxEntries;
  if(!Number.isSafeInteger(cap)||cap<=0)throw new TypeError('maxEntries must be a positive integer');
  const entries=[]; let seq=0; let dropped=0;
  function record(input={}){
    const command=redact(reqStr(input.command,'record: command')).slice(0,2000);
    const exitCode=input.exitCode===undefined?null:input.exitCode;
    if(exitCode!==null&&!Number.isSafeInteger(exitCode))throw new TypeError('record: exitCode must be an integer or null (unknown)');
    const e={id:++seq,command,exitCode,
      outcome:exitCode===null?'unknown':exitCode===0?'success':'failure',
      session:typeof input.session==='string'?input.session:null,
      at:typeof input.at==='number'?input.at:null};
    entries.push(e);
    while(entries.length>cap){entries.shift();dropped++;}
    return {...e};
  }
  function search(query){
    const q=reqStr(query,'search: query').toLowerCase();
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
