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

test('actual merged registry keeps Scout, Update, sealed receipts, scoped IPC and expanded lifecycle reset points',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  const main=read('src/desktop/main.js'),app=read('src/ui/app.mjs');
  assert.equal((main.match(/const scout=scoutApi\(\);/g)||[]).length,1);
  assert.equal((main.match(/\.\.\.scoutActions,/g)||[]).length,1);
  assert.match(main,/\.\.\.sealedReceipts\.actions,/);
  for(const name of ['updateInfo','updateCheck','updateVerify'])assert.match(main,new RegExp(name+':'));
  assert.match(main,/if\(value\)\{[^\n]*sealedReceipts\.clear\(\);clearBroadcast\(\);hub\.stopAll\(\)/);
  assert.match(main,/worldsSwitch:\(id\)=>\{[^\n]*sealedReceipts\.clear\(\);clearBroadcast\(\);/);
  assert.match(main,/worldsArchive:\(id\)=>\{\s*[^\n]*sealedReceipts\.clear\(\);clearBroadcast\(\);hub\.close\(id\)/);
  assert.match(main,/app\.on\('will-quit'[\s\S]*?sealedReceipts\.clear\(\);scout\.clear\(\);hub\.closeAll\(\)/);
  assert.match(main,/const clearBroadcast=\(\)=>\{let failed=false;try\{localSpeech\.clear\(\);\}catch\{failed=true;\}try\{localOcr\.clear\(\);\}catch\{failed=true;\}try\{scout\.clear\(\)/);
  assert.match(main,/if\(choice\.response===1\)\{localSpeech\.clear\(\);localOcr\.clear\(\);scout\.clear\(\);layoutProfiles\.clear\(\)/);
  for(const event of ['closed','render-process-gone','did-start-navigation','window-all-closed'])assert.match(main,new RegExp("'"+event+"'[^\\n]*clearBroadcast\\(\\)"));
  assert.match(main,/const scoutActions=Object\.fromEntries\(Object\.entries\(scout\.actions\)\.map/);
  assert.match(main,/if\(!scoutAvailable\(\)\)throw Error/);
  assert.match(main,/scoutAvailable=\(\)=>Boolean\(worlds&&win&&!win\.isDestroyed\(\)&&!organizationPickerOpen&&organizations\.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown\.canBegin\(\)\)/);
  assert.match(main,/scoutAvailable:scoutAvailable\(\)/);
  assert.equal((main.match(/scout\.clear\(\)/g)||[]).length,3);
  const roots=main.match(/const rootActions=\[([^\n]*)\]/)[1];
  assert.doesNotMatch(roots,/scout/i);
  assert.match(main,/event\.sender !== win\.webContents \|\| event\.senderFrame !== win\.webContents\.mainFrame/);
  assert.match(main,/scope!==worlds\.activeId/);
  assert.match(app,/scout:scoutPanel,.*updates:updatePanel/);
  assert.match(app,/updates:'System Update Center · manual releases',scout:'Scout tools/);
  assert.match(app,/button\('Scout tools',\(\)=>openPanel\('scout'\)\)/);
  const {DISTRICTS}=await import('../src/ui/colony-map.mjs');
  const observatory=DISTRICTS.find(d=>d.id==='observatory');
  assert.deepEqual(observatory.more,[['Worker capacity preview','workerCapacity'],['Research Lab','research'],['Local AI Setup','localai'],['Scout tools','scout']]);
});

test('actual Scout desktop availability and existing IPC refuse wrong sender/world, next organization and shutdown',async()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const source=fs.readFileSync(require('node:path').join(__dirname,'../src/desktop/main.js'),'utf8');
  const expression=source.match(/const scoutAvailable=(.*);/)[1];
  const owner={isDestroyed:()=>false},ctx={worlds:{activeId:'a'},win:owner,organizationPickerOpen:false,organizations:{selectedId:'org'},ACTIVE_ORGANIZATION:'org',broadcastShutdown:{canBegin:()=>true}};
  const available=vm.runInNewContext(expression,ctx);
  assert.equal(available(),true);
  ctx.worlds=null;assert.equal(available(),false);ctx.worlds={activeId:'a'};
  ctx.win=null;assert.equal(available(),false);ctx.win={isDestroyed:()=>true};assert.equal(available(),false);ctx.win=owner;
  ctx.organizationPickerOpen=true;assert.equal(available(),false);ctx.organizationPickerOpen=false;
  ctx.organizations.selectedId='other';assert.equal(available(),false);ctx.organizations.selectedId='org';
  ctx.broadcastShutdown.canBegin=()=>false;assert.equal(available(),false);
  ctx.broadcastShutdown.canBegin=()=>true;assert.equal(available(),true);
  const real=scoutApi(),prefix=source.indexOf('const scoutActions='),end=source.indexOf('const broadcastScope=',prefix);
  const actions=vm.runInNewContext(source.slice(prefix,end)+';scoutActions',{scout:real,scoutAvailable:available});
  assert.deepEqual(Object.keys(actions),Object.keys(real.actions));
  actions.scoutBudgetSet({limitCents:100});assert.equal(actions.scoutState().budget.limitCents,100);
  ctx.organizations.selectedId='other';
  assert.throws(()=>actions.scoutBudgetSet({limitCents:0}),/unavailable/);
  assert.throws(()=>actions.scoutState(),/unavailable/);
  assert.equal(real.actions.scoutState().budget.limitCents,100);
  ctx.organizations.selectedId='org';actions.scoutPatrolReset();
  assert.equal(actions.scoutState().budget.limitCents,100);
  const start=source.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),stop=source.indexOf('\n  });',start);
  const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
  let handler;
  vm.runInNewContext(source.slice(start,stop+6),{api:actions,win,worlds:{activeId:'a'},ipcMain:{handle:(_name,fn)=>handler=fn}});
  assert.equal((await handler({sender:{},senderFrame:win.webContents.mainFrame},'scoutBudgetSet',[{limitCents:0}],'a')).error,'Invalid sender.');
  assert.equal((await handler({...event,senderFrame:{}},'scoutBudgetSet',[{limitCents:0}],'a')).error,'Invalid sender.');
  assert.match((await handler(event,'scoutBudgetSet',[{limitCents:0}],'b')).error,/active world changed/);
  assert.match((await handler(event,'scoutState',[],null)).error,/active world changed/);
  ctx.organizations.selectedId='other';assert.match((await handler(event,'scoutBudgetSet',[{limitCents:0}],'a')).error,/unavailable/);
  assert.equal(real.actions.scoutState().budget.limitCents,100);
  ctx.organizations.selectedId='org';assert.equal((await handler(event,'scoutBudgetSet',[{limitCents:0}],'a')).value.limitCents,0);
});
