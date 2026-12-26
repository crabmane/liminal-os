// Installed reference-pack procedure review. Text is never an executable skill.
const PAGE_FORMAT='liminal-academy-skill-page/1',REPORT_FORMAT='liminal-academy-skill-review/1',PAGE=12;
const pack=x=>typeof x==='string'&&x.length<=50&&/^[a-z][a-z0-9-]*$/.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const ver=x=>typeof x==='string'&&x.length<=20&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const path=x=>typeof x==='string'&&x.length<=44&&/^[a-z][a-z0-9-]{0,39}\.(txt|md)$/.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(x);
const hash=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const plain=x=>typeof x==='string'&&x.length<=4096&&new TextEncoder().encode(x).byteLength<=4096&&!/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x);
const kinds=['hardcoded-secret','destructive-command','exfiltration','non-allowlisted-url'];
const patterns=['secret-assignment','private-key-block','known-token-format','bearer-token','rm-rf','mkfs','dd-to-device','write-to-device','pipe-to-shell','post-env-or-data-to-external-url','post-to-external-url','secret-in-url','url-not-allowlisted'];
const validFinding=f=>exact(f,['kind','pattern','severity','line'])&&kinds.includes(f.kind)&&patterns.includes(f.pattern)&&['high','medium'].includes(f.severity)&&Number.isSafeInteger(f.line)&&f.line>=1&&f.line<=4096;
const sha=async s=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
function validPage(v,o){return exact(v,['worldId','format','ticket','offset','entries','more'])&&typeof v.worldId==='string'&&v.format===PAGE_FORMAT&&uuid(v.ticket)&&v.offset===o&&typeof v.more==='boolean'&&Array.isArray(v.entries)&&v.entries.length<=PAGE&&(!v.more||v.entries.length===PAGE)&&v.entries.every(e=>exact(e,['packId','version','manifestDigest','assets'])&&pack(e.packId)&&ver(e.version)&&hash(e.manifestDigest)&&Array.isArray(e.assets)&&e.assets.length>=1&&e.assets.length<=8&&e.assets.every(path)&&new Set(e.assets).size===e.assets.length)&&new Set(v.entries.map(e=>e.packId+'@'+e.version)).size===v.entries.length;}
async function validReport(v,page,selection,entries){
 if(!exact(v,['worldId','format','packId','asset','records','diff'])||v.worldId!==page.worldId||v.format!==REPORT_FORMAT||v.packId!==selection.packId||v.asset!==selection.asset||!Array.isArray(v.records)||v.records.length!==entries.length)return false;
 for(let i=0;i<entries.length;i++){
  const r=v.records[i],e=entries[i];if(!exact(r,['version','manifestDigest','status','procedureSha256','text','safetyRefusal','findings','findingCount'])||r.version!==e.version||r.manifestDigest!==e.manifestDigest||typeof r.safetyRefusal!=='boolean'||!Array.isArray(r.findings)||r.findings.length>64||!r.findings.every(validFinding)||!Number.isSafeInteger(r.findingCount)||r.findingCount<0||r.findingCount>65536||r.findings.length!==Math.min(64,r.findingCount))return false;
  if(r.status==='withheld'){if(r.text!==null||r.procedureSha256!==null||!r.safetyRefusal&&!r.findingCount)return false;}
  else if(r.status!=='no-findings'||r.safetyRefusal||r.findingCount!==0||!plain(r.text)||!r.text.trim()||!hash(r.procedureSha256)||await sha(r.text)!==r.procedureSha256)return false;
 }
 if(entries.length!==2||v.records.some(r=>r.status==='withheld'))return v.diff===null;
 const d=v.diff;return exact(d,['addedCount','removedCount','added','removed'])&&Array.isArray(d.added)&&Array.isArray(d.removed)&&d.addedCount===d.added.length&&d.removedCount===d.removed.length&&d.added.length<=4096&&d.removed.length<=4096&&d.added.every(x=>plain(x)&&!x.includes('\n'))&&d.removed.every(x=>plain(x)&&!x.includes('\n'))&&new TextEncoder().encode(d.added.join('\n')).byteLength<=4096&&new TextEncoder().encode(d.removed.join('\n')).byteLength<=4096;
}
export function academySkillLibraryPanel({call,node,button,row,text,isCurrent}){
 const root=node('section',null,{'aria-label':'Academy skill reference library'}),controls=node('div'),out=node('div',null,{role:'status','aria-live':'polite'});
 let page=null,turn=0,busy=false;
 const active=()=>root.isConnected&&isCurrent();
 function sync(){if(active()){load.disabled=busy;next.disabled=busy||!page?.more;}}
 async function read(offset){
  if(!active()||busy||offset!==0&&(!page?.more||offset!==page.offset+PAGE))return;
  let mine=++turn;page=null;busy=true;controls.replaceChildren();out.replaceChildren();sync();
  const current=()=>active()&&mine===turn;
  try{
   const result=await call('ecosystem.academySkillPage',offset);if(!current())return;if(!validPage(result,offset))throw Error();page=result;
   const main=node('select',null,{'aria-label':'Saved skill pack version'}),asset=node('select',null,{'aria-label':'Saved procedure asset'}),compare=node('select',null,{'aria-label':'Optional comparison version'});
   const option=(v,label)=>node('option',label,{value:v});const key=e=>e.packId+'@'+e.version;
   main.append(option('','Choose saved pack version'));for(const e of result.entries)main.append(option(key(e),key(e)));
   const approval=node('input',null,{type:'checkbox','aria-label':'Approve exact read-only skill reference review'}),label=node('label');label.append(approval,node('span','Review only these exact saved reference assets as data. No execution or permission change.'));
   let used=false,reading=false,selectionEpoch=0;
   const mounted=()=>current()&&page===result&&controls.contains(main)&&controls.contains(asset)&&controls.contains(compare)&&controls.contains(approval)&&controls.contains(inspect);
   const chosen=()=>result.entries.find(e=>key(e)===main.value),other=()=>result.entries.find(e=>e.packId===chosen()?.packId&&e.version===compare.value&&e.version!==chosen()?.version&&e.assets.includes(asset.value));
   function exactChoice(){const e=chosen();if(!e||!e.assets.includes(asset.value)||compare.value!==''&&!other())return null;return {packId:e.packId,version:e.version,asset:asset.value,compareVersion:compare.value||null};}
   const state=()=>{if(mounted())inspect.disabled=used||reading||!approval.checked||!exactChoice();};
   const reset=()=>{selectionEpoch++;approval.checked=false;out.replaceChildren();state();};
   const changeCompare=()=>{compare.replaceChildren(option('','No comparison'));for(const e of result.entries)if(e.packId===chosen()?.packId&&e.version!==chosen()?.version&&e.assets.includes(asset.value))compare.append(option(e.version,e.version));};
   main.addEventListener('change',()=>{if(!mounted())return;asset.replaceChildren(option('','Choose saved asset'));for(const a of chosen()?.assets??[])asset.append(option(a,a));changeCompare();reset();});
   asset.addEventListener('change',()=>{if(mounted()){changeCompare();reset();}});compare.addEventListener('change',()=>{if(mounted())reset();});
   approval.addEventListener('change',()=>{if(mounted()){selectionEpoch++;out.replaceChildren();state();}});
   const inspect=button('Review saved skill reference',async()=>{
    const selection=exactChoice();if(!mounted()||used||reading||!approval.checked||!selection)return;const entries=[chosen(),...(selection.compareVersion===null?[]:[other()])],g=selectionEpoch;
    const same=()=>mounted()&&selectionEpoch===g&&approval.checked&&JSON.stringify(exactChoice())===JSON.stringify(selection);
    used=true;reading=true;state();out.replaceChildren(text('Checking selected references locally…',true));
    try{
     const v=await call('ecosystem.academySkillInspect',{ticket:result.ticket,...selection,approved:true});if(!same())return;
     if(!await validReport(v,result,selection,entries))throw Error();if(!same())return;
     const cards=v.records.map(r=>{const box=node('section');box.append(node('h4',v.packId+' · '+r.version+' / '+v.asset),text('Stored manifest SHA-256 '+r.manifestDigest,true));
      if(r.status==='withheld'){box.append(text('Text withheld: '+r.findingCount+' scanner finding(s)'+(r.safetyRefusal?' and/or unsafe text shape or known secret pattern.':'.'),true));for(const f of r.findings)box.append(text(`Line ${f.line} · ${f.severity} · ${f.kind} (${f.pattern})`,true));}
      else{const copy=node('textarea',null,{rows:6,readonly:'','aria-label':'Saved procedure text '+r.version});copy.value=r.text;box.append(text('No configured scanner findings. Not a safety certification, permission or executable skill.',true),text('Procedure SHA-256 '+r.procedureSha256,true),copy);}return box;});
     if(v.diff){const diff=node('section');diff.append(node('h4',`Pinned version comparison: +${v.diff.addedCount} / −${v.diff.removedCount} lines`));for(const [label,lines] of [['Added',v.diff.added],['Removed',v.diff.removed]]){const content=node('textarea',null,{rows:4,readonly:'','aria-label':label+' procedure lines'});content.value=lines.join('\n');diff.append(text(label),content);}cards.push(diff);}
     out.replaceChildren(...cards,text('The source pack remains unchanged. This transient review cannot grant permissions, approve a skill, stamp a run, or promote a studio.',true));
    }catch{if(same())out.replaceChildren(text('Skill reference review unavailable or changed; reload the library page.',true));}
    finally{reading=false;state();}
   },false,true);
   asset.append(option('','Choose saved asset'));compare.append(option('','No comparison'));
   controls.replaceChildren(text('Saved versions on this page: '+result.entries.length+'. Select a version, one asset and optionally another listed version of the same pack and asset.',true),row(main,asset,compare),label,inspect);state();
  }catch{if(current())out.replaceChildren(text('Skill Library page unavailable. No saved data was changed.',true));}
  finally{if(current()){busy=false;sync();}}
 }
 const load=button('Load saved skill references',()=>read(0)),next=button('Next saved skill versions',()=>{if(page)void read(page.offset+PAGE);},false,true);
 root.append(node('h3','AI University · Skill Library'),text('Inspect an installed Exchange plain-text reference pack as a reusable procedure, or compare the same asset across two pinned versions on this page. Existing immutable pack versions are the source. This is a local data-only scan and version comparison, never an enabled capability. Flagged text is withheld; the scan is incomplete by nature.',true),row(load,next),controls,out);return root;
}
