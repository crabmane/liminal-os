'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const {scoutApi}=require('../src/desktop/scout-api');

// Minimal fakes mirroring the six core modules' public shapes (read from
// the repo). In CI the real modules are required by defaultDeps().
function fakes(){
  return {
    createContextBom:({windowTokens})=>{const blocks=[];return{
      addBlock:b=>blocks.push(b),
      report:()=>({windowTokens,usedTokens:blocks.reduce((n,b)=>n+(b.tokens||0),0),blocks})};},
    createEnvelope:({limitCents})=>{const lines=[];return{
      authorize:r=>({allowed:limitCents>0&&r.estimatedCents<=limitCents-lines.reduce((n,l)=>n+l.actualCents,0)}),
      record:e=>lines.push(e),
      receipt:()=>({limitCents,spentCents:lines.reduce((n,l)=>n+l.actualCents,0),lines})};},
    createSkillRegistry:()=>{const skills=[];return{
      publish:i=>{const s={...i,status:'approved',findings:[],hash:'h',publishedAt:null};skills.push(s);return s;},
      approve:(name,version)=>skills.find(s=>s.name===name&&s.version===version),
      list:()=>skills};},
    createTraceStore:()=>{const traces=[];return{
      leave:i=>{const t={id:'t1',...i};traces.push(t);return t;},
      list:loc=>traces.filter(t=>t.locationId===loc),rate:()=>({ok:true})};},
    createPatrol:()=>{let rounds=0;return{
      observe:(snap,base)=>Object.keys(base).filter(k=>snap[k]!==base[k]).map(k=>({key:k,kind:'changed'})),
      round:({anomalies,playerCall})=>{rounds++;return{correct:(anomalies.length>0)===(playerCall==='turn-back'),rounds};},
      state:()=>({streak:0,rounds,correct:0,escaped:false}),reset:()=>({streak:0,rounds:0,correct:0,escaped:false})};},
    createWatchtower:()=>{const mons=new Map();return{
      addMonitor:c=>{mons.set(c.id,{...c,last:null});return c;},
      listMonitors:()=>[...mons.values()].map(({last,...m})=>m),
      record:(id,r)=>{mons.get(id).last=r;},
      status:id=>({state:mons.get(id).last?(mons.get(id).last.ok===null?'unknown':mons.get(id).last.ok?'up':'down'):'unknown',uptimePct:null,checks:mons.get(id).last?1:0}),
      summary:()=>({up:0,down:0,unknown:mons.size,stale:0,total:mons.size})};},
  };
}

test('scoutState: unconfigured context/budget are null, persistence not claimed',()=>{
  const {actions}=scoutApi({deps:fakes(),now:()=>1000});
  const s=actions.scoutState();
  assert.equal(s.context,null); assert.equal(s.budget,null); assert.equal(s.persisted,false);
  assert.throws(()=>actions.scoutBudgetAuthorize({label:'x',estimatedCents:1}),/not authorized by default/);
});
test('budget kill switch: $0 envelope refuses authorization',()=>{
  const {actions}=scoutApi({deps:fakes(),now:()=>1000});
  actions.scoutBudgetSet({limitCents:0});
  assert.equal(actions.scoutBudgetAuthorize({label:'call',estimatedCents:0}).allowed,false);
  actions.scoutBudgetSet({limitCents:500});
  assert.equal(actions.scoutBudgetAuthorize({label:'call',estimatedCents:100}).allowed,true);
  actions.scoutBudgetRecord({label:'call',actualCents:100});
  assert.equal(actions.scoutState().budget.spentCents,100);
});
test('skill views never echo skill text',()=>{
  const {actions}=scoutApi({deps:fakes(),now:()=>1000});
  const v=actions.scoutSkillPublish({name:'deploy',version:'1',text:'secret procedure body'});
  assert.ok(!('text' in v)); assert.ok(!JSON.stringify(actions.scoutState()).includes('secret procedure'));
});
test('patrol round diffs real maps; watchtower unknown stays unknown',()=>{
  const {actions}=scoutApi({deps:fakes(),now:()=>1000});
  const r=actions.scoutPatrolRound({baseline:{cron:'ok'},snapshot:{cron:'stalled'},call:'turn-back'});
  assert.equal(r.correct,true); assert.equal(r.anomalies[0].key,'cron');
  actions.scoutMonitorAdd({id:'site',label:'Site',kind:'http',target:'https://example.invalid',intervalMs:60000});
  assert.equal(actions.scoutState().monitors[0].status.state,'unknown','unprobed is not up');
  assert.equal(actions.scoutMonitorRecord({id:'site',result:{ok:null}}).state,'unknown');
  assert.throws(()=>actions.scoutMonitorRecord({id:'site',result:{ok:'yes'}}),/true, false, or null/);
});
test('clear() resets per-world state',()=>{
  const api=scoutApi({deps:fakes(),now:()=>1000});
  api.actions.scoutBudgetSet({limitCents:100}); api.clear();
  assert.equal(api.actions.scoutState().budget,null);
});
test('panel line helpers label unknown honestly',async()=>{
  const panel=await import('../src/ui/scout-panel.mjs');
  assert.match(panel.contextLines(null)[0],/not started/);
  assert.match(panel.budgetLines(null)[0],/not authorized by default/);
  assert.match(panel.budgetLines({limitCents:0,spentCents:0,remainingCents:0,overByCents:0,lines:[]})[0],/kill switch is ON/);
  assert.match(panel.watchtowerLines({monitors:[]})[0],/nothing is shown as up/);
  assert.equal(panel.pct(null),'unknown');
});

test('real Scout factory resets all actual local state without entering providers or probes',()=>{
  const api=scoutApi({now:()=>1700000000000}),a=api.actions;
  const empty=a.scoutState();
  a.scoutContextStart({windowTokens:100});
  a.scoutContextAdd({kind:'user',label:'fixture',tokens:8,visibleToUser:true});
  a.scoutBudgetSet({limitCents:100});
  a.scoutBudgetRecord({label:'fixture only',actualCents:2});
  a.scoutSkillPublish({name:'fixture',version:'1',text:'Sort local notes.'});
  a.scoutTraceLeave({locationId:'fixture',phraseId:'try-logs'});
  a.scoutPatrolRound({baseline:{x:1},snapshot:{x:2},call:'turn-back'});
  a.scoutMonitorAdd({id:'fixture',label:'Fixture',kind:'http',target:'https://example.invalid',intervalMs:60000});
  assert.equal(a.scoutState().context.usedTokens,8);
  assert.equal(a.scoutState().budget.spentCents,2);
  assert.equal(a.scoutState().skills.length,1);
  assert.equal(a.scoutState().monitors[0].status.state,'unknown');
  assert.equal(a.scoutState().patrol.rounds,1);
  assert.equal(a.scoutTraceList('fixture').length,1);
  api.clear();
  assert.deepEqual(a.scoutState(),empty);
  const cleared=a.scoutTraceList('fixture');
  assert.equal(cleared.length,0);
  assert.equal(cleared.expiredCount,0);
  assert.equal(cleared.prunedCount,0);
});

test('actual merged registry keeps Scout, Update, sealed receipts, scoped IPC and four reset points',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  const main=read('src/desktop/main.js'),app=read('src/ui/app.mjs');
  assert.equal((main.match(/const scout=scoutApi\(\);/g)||[]).length,1);
  assert.equal((main.match(/\.\.\.scout\.actions,/g)||[]).length,1);
  assert.match(main,/\.\.\.sealedReceipts\.actions,/);
  for(const name of ['updateInfo','updateCheck','updateVerify'])assert.match(main,new RegExp(name+':'));
  assert.match(main,/if\(value\)\{[^\n]*sealedReceipts\.clear\(\);scout\.clear\(\);hub\.stopAll\(\)/);
  assert.match(main,/worldsSwitch:\(id\)=>\{[^\n]*sealedReceipts\.clear\(\);scout\.clear\(\);/);
  assert.match(main,/worldsArchive:\(id\)=>\{\s*[^\n]*sealedReceipts\.clear\(\);scout\.clear\(\);seal\.forget\(stationWorld\(id\)\);hub\.close\(id\);station\.forget\(id\)/);
  assert.match(main,/app\.on\('will-quit'[\s\S]*?sealedReceipts\.clear\(\);scout\.clear\(\);\s*for\(const id of hub\.worlds\.keys\(\)\)seal\.forget\(stationWorld\(id\)\);\s*sitePreviewer\?\.close\(\);\s*mediaFiles\.stopBringIns\(\);\s*hub\.closeAll\(\)/);
  assert.equal((main.match(/scout\.clear\(\)/g)||[]).length,4);
  const roots=main.match(/const rootActions=\[([^\n]*)\]/)[1];
  assert.doesNotMatch(roots,/scout/i);
  assert.match(main,/event\.sender !== win\.webContents \|\| event\.senderFrame !== win\.webContents\.mainFrame/);
  assert.match(main,/scope!==worlds\.activeId/);
  const {panelCaptions, DESKTOP_APP_IDS}=await import('../src/ui/panels.mjs');
  assert.match(app,/updates:updatePanel,/);
  assert.match(app,/scout:scoutPanel,/);
  assert.match(app,/const captions=panelCaptions;/);
  assert.equal(panelCaptions.updates,'System Update Center · manual releases');
  assert.match(panelCaptions.scout,/^Scout tools/);
  for(const id of ['updates','scout']) assert.equal(DESKTOP_APP_IDS.filter(k=>k===id).length,1);
  assert.match(app,/button\('Scout tools',\(\)=>openPanel\('scout'\)\)/);
  const {DISTRICTS}=await import('../src/ui/colony-map.mjs');
  const observatory=DISTRICTS.find(d=>d.id==='observatory');
  assert.deepEqual(observatory.more,[['Treasury','treasury'],['Ledger','ledger'],['Model Lab','models'],['Research Lab','research'],['Scout tools','scout'],['Station Board','station']]);
});
