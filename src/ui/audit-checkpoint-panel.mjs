import {securityConditionsPanel} from './security-conditions-panel.mjs';
// An owner manually retains a digest outside LIMINAL OS. This desk creates or
// compares a bounded historical prefix; it is not a signature nor a live alarm.
const FORMAT='liminal-harness-audit/1',LIMIT=4096;
const count=n=>Number.isSafeInteger(n)&&n>=1&&n<=LIMIT;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function parsed(token){
  if(typeof token!=='string'||token.length>160)return null;
  const m=/^liminal-harness-audit\/1:[0-9a-f]{64}:([1-9][0-9]{0,3}):[0-9a-f]{64}$/.exec(token);
  return m&&m[0]===token&&count(Number(m[1]))?Number(m[1]):null;
}
export function auditCheckpointPanel(ctx){
  const {auditCurrent,auditCall,worldId,node,text,row,button}=ctx;
  const review=securityConditionsPanel(ctx);
  const section=node('section',null,{'aria-label':'Security Bureau audit checkpoint'});
  const status=node('p','No audit checkpoint read.',{role:'status','aria-live':'polite'});
  const token=node('textarea',null,{'aria-label':'Retained checkpoint to compare',maxlength:'160',rows:'3',spellcheck:'false',autocomplete:'off'});
  const output=node('textarea',null,{'aria-label':'New private checkpoint to retain',readonly:'',rows:'3',spellcheck:'false',autocomplete:'off',hidden:''});
  let generation=0,busy=false,closed=false;
  const active=()=>section.isConnected&&!closed&&auditCurrent();
  function sync(){create.disabled=closed||busy;verify.disabled=closed||busy||!parsed(token.value);token.disabled=closed;}
  function clear(message='No audit checkpoint read.',close=false){
    generation++;busy=false;closed=closed||close;token.value='';output.value='';output.hidden=true;output.setAttribute('hidden','');status.textContent=message;sync();
  }
  async function run(input){
    if(!active()||busy||input!==null&&!parsed(input))return;
    const g=++generation;busy=true;output.value='';output.hidden=true;output.setAttribute('hidden','');sync();
    status.textContent=input===null?'Reading bounded local event prefix…':'Comparing the selected retained checkpoint…';
    const owns=()=>active()&&g===generation&&(input===null||token.value===input);
    try{
      const r=await auditCall(input);if(!owns())return;
      if(!r||r.format!==FORMAT||r.worldId!==worldId||!count(r.through))throw Error();
      if(input===null){
        if(!exact(r,['format','worldId','status','through','checkpoint'])||r.status!=='created'||parsed(r.checkpoint)!==r.through)throw Error();
        output.value=r.checkpoint;output.hidden=false;output.removeAttribute('hidden');
        status.textContent='Checkpoint created for retained events #1–'+r.through+'. Select and copy this private token to a separate trusted record. No checkpoint is saved by this app.';
      }else{
        if(!exact(r,['format','worldId','status','through'])||r.through!==parsed(input)||!['match','different'].includes(r.status))throw Error();
        status.textContent=r.status==='match'?'Match: the reviewed prefix #1–'+r.through+' matches the pasted checkpoint. Later events were not checked.'
          :'Different: the reviewed prefix #1–'+r.through+' does not match. Preserve your original checkpoint; this is not proof of who or what changed it.';
      }
    }catch{if(owns())status.textContent='Unavailable: incomplete, invalid, foreign or changed scope, or outside the review limits. No match was established.';}
    finally{if(g===generation&&active()){busy=false;sync();}}
  }
  const create=button('Create current audit checkpoint',()=>void run(null)),verify=button('Compare retained checkpoint',()=>void run(token.value));
  token.addEventListener('input',()=>{generation++;busy=false;output.value='';output.hidden=true;output.setAttribute('hidden','');status.textContent='Checkpoint selection changed. Compare explicitly.';sync();});
  section.addEventListener('liminal-audit-checkpoint-clear',()=>{clear('Checkpoint selection cleared. Read explicitly again.');review.reset();});
  section.addEventListener('liminal-audit-checkpoint-close',()=>{clear('Audit selection changed. Reopen the Security Bureau.',true);review.reset(true);});
  section.append(text('This local check covers contiguous typed Harness event IDs from #1, including recorded metadata and event data, not all project or device records. Creation requires 1–4,096 events and at most 8 MiB of event field bytes. The comparison reads only the checkpoint’s prefix. No event contents leave the process through this desk.',true),
    row(create),output,text('Paste a previously retained private token from an independent record. This checks equality to that token, not authenticity, trusted time, authority, unrecorded activity or tamper-proof history. Tokens are bound to this world and profile location; moving/copying a profile changes its scope. Nothing here grants permission or changes data.',true),token,row(verify,button('Clear checkpoint fields',()=>{if(active())clear();})),status,review.section);sync();return section;
}
