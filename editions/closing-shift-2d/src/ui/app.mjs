import { ROOMS, accessible, walkPath, drawMap } from './map.mjs';

const $ = (id) => document.getElementById(id);
const call = (...args) => window.mall.call(...args);
const notes = $('notice');
const controls = $('directory'), panel = $('panel'), picture = $('mall-map'), stop = $('stop');
const asText = (status) => ({ choice:'Needs your choice', blocked:'Blocked', review:'Patch ready for review' })[status] ?? status;
const projectLabel = (id) => data.projects.find((p)=>p.id===id)?.label ?? 'Sample project';
const date = (x) => new Date(x).toLocaleString();
const isControl = (el) => !!el?.closest?.('input, select, textarea, button, a');
let data = { projects:[], receipts:[], events:[], paused:false };
let room='atrium', pos=[...ROOMS.atrium.at], selected=null, receipt=null, moving=0, busy=false;

function node(tag,text,attrs={}) {
  const e=document.createElement(tag);
  if(text!=null) e.textContent=text;
  for(const [k,v] of Object.entries(attrs)) if(v!=null && v!==false) e.setAttribute(k,v===true?'':String(v));
  return e;
}
function button(text,fn,primary=false,disabled=false) {
  const b=node('button',text,{class:primary?'primary':null,disabled});
  b.addEventListener('click',fn); return b;
}
function title(text) { return node('h2',text,{tabindex:-1}); }
function row(...items) { const r=node('div',null,{class:'row'}); r.append(...items); return r; }
function box(...items) { const b=node('div',null,{class:'readout'}); b.append(...items); return b; }
function text(value,muted=false) { return node('p',value,{class:muted?'muted':null}); }
const dirs={};
for(const [id,r] of Object.entries(ROOMS)){
  const b=button(r.code+' '+r.label,()=>go(id));
  controls.append(b); dirs[id]=b;
}
function say(msg=''){ notes.textContent=msg; }
async function refresh(){
  data=await call('summary');
  if(!data.projects.some((p)=>p.id===selected)) selected=data.projects[0]?.id??null;
}
function focusTitle(){ panel.querySelector('h2')?.focus(); }
async function act(fn){
  if(busy) return;
  busy=true;
  try { say(''); await fn(); await refresh(); render(); focusTitle(); }
  catch(err){ say(err.message); }
  finally { busy=false; }
}
function go(id){
  moving++; room=id; pos=[...ROOMS[id].at]; say(''); render(); focusTitle();
}
async function travel(to,id){
  if(!accessible(...to)) return;
  const trip=++moving, steps=walkPath(pos,to);
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    if(steps.length){pos=to;renderMap();}
    if(id)go(id);
    return;
  }
  if(!steps.length && pos.join(':')!==to.join(':')) return;
  for(const step of steps){
    if(trip!==moving) return;
    pos=step; renderMap();
    await new Promise((resolve)=>setTimeout(resolve,46));
  }
  if(id && trip===moving) go(id);
}
function renderMap(){
  drawMap(picture,pos,room,{ shop:!!selected, arcade:!!data.receipts.length, outbox:!!data.receipts.length },(target,id)=>travel(target,id));
}
async function showReceipt(id){
  if(id!==null) receipt=await call('receipt',id); else receipt=null;
  go('outbox');
}
function evidence(label,records) {
  const el=node('div',null,{class:'readout'});
  el.append(node('h3',label));
  if(!records?.length){el.append(text('No link evidence.',true));return el;}
  const list=node('ul');
  for(const x of records) list.append(node('li',`README.md:${x.line} → ${x.target}: ${x.exists?'found':'missing'}`));
  el.append(list); return el;
}
function checklist(items){
  const list=node('ol',null,{class:'workflow'});
  for(const [status,label] of items){
    const li=node('li');
    li.append(node('span',status==='done'?'✓':status==='waiting'?'…':'·',{'aria-hidden':'true'}),node('div',status==='done'?label+' · Recorded':status==='waiting'?label+' · Waiting':label));
    list.append(li);
  }
  return list;
}
function roadmap(){
  const d=node('details',null,{class:'roadmap'});d.append(node('summary','Dreamworld roadmap'));
  d.append(text('Planned, not installed. This preview ships only the mall and the scripted local check.',true));
  const l=node('ul');
  for(const label of ['Exchange · shared asset and workflow packs','Network · private workers','Academy · skills and evaluations','Studios · production workspaces','Multiverse · separate persistent worlds']){
    l.append(node('li',label));
  }
  d.append(l);return d;
}
function projectOptions(){
  const list=node('select',null,{id:'project-select','aria-label':'Current rehearsal project'});
  for(const p of data.projects) list.append(node('option',p.label+' · '+p.id.slice(0,6),{value:p.id,selected:p.id===selected}));
  list.addEventListener('change',()=>{selected=list.value; render(); $('project-select')?.focus();});
  return list;
}
function receiptOptions(){
  const current=receipt?.id, list=node('select',null,{id:'receipt-select','aria-label':'Saved receipts'});
  for(const r of data.receipts) list.append(node('option',`#${r.id} · ${asText(r.status)}`,{value:r.id,selected:r.id===current}));
  list.addEventListener('change',()=>act(async()=>{await showReceipt(Number(list.value)); $('receipt-select')?.focus();}));
  return list;
}
function render(){
  renderMap();
  stop.textContent=data.paused?'Resume dispatch':'Stop new jobs';
  stop.setAttribute('aria-pressed',String(data.paused));
  Object.entries(dirs).forEach(([id,el])=>{
    if(id===room) el.setAttribute('aria-current','location'); else el.removeAttribute('aria-current');
  });
  const content=[];
  if(room==='atrium'){
    content.push(title('Atrium'),text('The shutters are down, but the directory is still lit. Claim a disposable storefront, run a real documentation check, and collect the receipt at Customer Service.'),
      row(button('Visit storefront',()=>go('shop'),true)),
      node('h3','Local workspace'), box(text(data.projects.length+' sample storefront(s) · '+data.receipts.length+' check receipt(s)'),
        text(data.paused?'Dispatch is stopped. Existing receipts are still readable.':'No background jobs. A check runs only when you approve it.',true)));
    if(data.events.length){ const list=node('ul');
      const names={'storefront.claimed':'Storefront claimed','check.review':'Patch verified','check.choice':'Waiting for a guide choice','check.blocked':'Check blocked','dispatch.paused':'Dispatch stopped','dispatch.resumed':'Dispatch resumed'};
      for(const event of data.events.slice(0,5)) list.append(node('li',names[event.kind]??event.kind));
      content.push(node('h3','Latest recorded activity'),list);
    }
    content.push(roadmap());
  }else if(room==='shop'){
    content.push(title('Storefront'),text('Open a disposable shop. The sample is stored locally, separate from your repositories.'),
      row(button('Claim sample',()=>act(async()=>{selected=(await call('claim','single')).id; say('Storefront claimed.');}),true),
        button('Claim two-guide sample',()=>act(async()=>{selected=(await call('claim','two')).id; say('Two-guide storefront claimed.');}))));
    if(data.projects.length){
      content.push(node('h3','Current project'),projectOptions(),row(button('Go to Arcade QA',()=>go('arcade'),true)));
    }
  }else if(room==='arcade'){
    content.push(title('Arcade QA'),text('Before dispatch, review the scope. This is a deterministic offline check, not an AI run.'),
      checklist([['pending','Check the original documentation link'],['pending','Draft the fix without touching the original'],['pending','Verify the proposed link'],['pending','Leave the diff at Customer Service']]));
    if(!selected){content.push(text('Claim a sample storefront first.'),button('Go to Storefront',()=>go('shop')));}
    else{
      content.push(box(node('h3',projectLabel(selected)),text('Read only README.md and docs/*.md in the sample. Check the original, test an in-memory draft and record the evidence. No shell, network, model, writes to the sample or merges.'),text('Cloud limit: $0. No schedule.',true)),
        row(button('Approve and run local check',()=>act(async()=>{const result=await call('run',selected,true); await refresh(); await showReceipt(result.id);}),true,data.paused)));
      if(data.paused) content.push(text('Dispatch is stopped. Use Resume dispatch to allow a check.',true));
    }
  }else{
    content.push(title('Customer Service'),text('Outbox receipts are local and persist after closing the app.',true));
    if(!data.receipts.length){content.push(text('The Outbox is empty.'),button('Go to Arcade QA',()=>go('arcade')));}
    else if(!receipt){
      content.push(button('Open latest receipt',()=>act(()=>showReceipt(data.receipts[0].id)),true));
      for(const item of data.receipts.slice(1,5)) content.push(button('Open receipt #'+item.id,()=>act(()=>showReceipt(item.id))));
    }else{
      const r=receipt;
      content.push(receiptOptions(),node('h3',asText(r.status)),node('p',`#${r.id} · ${projectLabel(r.project)} · ${date(r.created)} · ${r.elapsedMs} ms · $0 cloud`,{class:'small muted'}),
        checklist([[r.before.some((x)=>!x.exists)?'done':'pending','Broken link found'],
          [r.patch?'done':r.status==='choice'?'waiting':'pending','Patch prepared'],
          [r.after?.length&&r.after.every((x)=>x.exists)?'done':'pending','Draft link verified'],
          ['done','Receipt saved']]),
        evidence('Original check',r.before));
      if(r.after) content.push(evidence('Draft check',r.after));
      if(r.status==='choice'){
        const follow=data.receipts.find((item)=>item.parent===r.id);
        content.push(text(follow?'A guide choice is already on file.':'More than one guide fits. No patch was prepared. Choose the intended target.'));
        if(follow) content.push(button('Open follow-up receipt #'+follow.id,()=>act(()=>showReceipt(follow.id)),true));
        else for(const guide of r.candidates) content.push(row(button('Use '+guide,()=>act(async()=>{const next=await call('choose',r.id,guide); await refresh(); await showReceipt(next.id);}),false,data.paused)));
      }
      if(r.status==='blocked') content.push(text('Expected one missing link and a matching start guide. No patch was prepared.'));
      if(r.patch){
        content.push(text('The proposed copy passed. The original files were not changed.'),node('pre',r.patch,{id:'patch'}),
          button('Export patch…',()=>act(async()=>{if(await call('export',r.id)) say('Patch exported.'); else say('Export cancelled.');}),true));
      }
    }
  }
  panel.replaceChildren(...content);
}
stop.addEventListener('click',()=>act(async()=>{await call('pause',!data.paused);say(data.paused?'Dispatch resumed.':'New checks are stopped.');}));
const keys={w:[0,-1],ArrowUp:[0,-1],a:[-1,0],ArrowLeft:[-1,0],s:[0,1],ArrowDown:[0,1],d:[1,0],ArrowRight:[1,0]};
window.addEventListener('keydown',(e)=>{
  if(isControl(e.target)||e.altKey||e.ctrlKey||e.metaKey) return;
  const m=keys[e.key]??keys[e.key?.toLowerCase()];
  if(m){
    e.preventDefault(); const p=[pos[0]+m[0],pos[1]+m[1]];
    if(accessible(...p)){moving++;pos=p;renderMap();}
  }else if(e.key?.toLowerCase()==='e'){
    const local=Object.keys(ROOMS).find((id)=>ROOMS[id].at.join(':')===pos.join(':'));
    if(local) go(local); else say('Walk to a room marker or use the directory.');
  }
});
try { await refresh(); render(); }
catch(err){ say(window.mall?err.message:'Start the desktop app with npm start or the Windows launcher.'); }
