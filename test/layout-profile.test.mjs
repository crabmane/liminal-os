import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {tempDir} from './tempdir.js';
import {Multiverse} from '../src/core/multiverse.js';
import {LayoutStore} from '../src/core/layout.js';
import {createLayoutProfileSession,layoutProfileScope,FORMAT} from '../src/core/layout-profile-session.js';
import {captureLayoutReadScope} from '../src/harness/read-scope.js';
const until=async(fn,label)=>{for(let i=0;i<600;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};
function setup(t){
 const worlds=new Multiverse(tempDir('layout-profile-')),b=worlds.create('Private other world'),modules=new Map(),owner={};let activeOrg='organization-A',allowed=true,resolve;
 const make=id=>{const layout=new LayoutStore(worlds.get(id).root);modules.set(id,{layout});return layout;};
 const a=make('default'),other=make(b.id);t.after(()=>{for(const v of modules.values())v.layout.close();worlds.close();});
 const scope=()=>allowed&&activeOrg==='organization-A'?layoutProfileScope(modules,{worldId:worlds.activeId,organizationId:activeOrg,instance:worlds.active,owner,paused:worlds.active.isPaused()}):null;
 resolve=scope;const session=createLayoutProfileSession({current:()=>resolve()});
 const api={layoutProfilesList:session.list,layoutProfilePreview:session.preview,layoutProfileRestore:session.restore};
 const page=()=>session.list(worlds.activeId),preview=(p,id=p.rows[0].id)=>session.preview(p.worldId,{ticket:p.ticket,id}),restore=(p,id=p.id)=>session.restore(p.worldId,{ticket:p.ticket,id});
 const put=(seed,rooms)=>a.import(JSON.stringify({version:1,seed,rooms}));
 const record=seed=>({version:1,seed,rooms:{a:'lamp',b:'sofa',c:'plant',d:'terminal'}});put('Retained alpha',record('').rooms);a.wingSet('Retained alpha',[3,3],'sofa');put('Current beta',{a:'plant',b:'lamp',c:'terminal',d:'empty'});other.seed('OTHER_PRIVATE');
 return {worlds,b,modules,a,other,owner,scope,session,api,page,preview,restore,record,allow:v=>allowed=v,org:v=>activeOrg=v,resolver:v=>resolve=v,open:make,switch:id=>{session.clear();worlds.switch(id);}};
}

test('actual retained local profiles compare exact current and selected, restore atomically, preserve undo, wing records and restart',t=>{
 const f=setup(t),a=f.a,b=f.other,before=a.export(),otherBefore=b.export(),count=()=>a.db.prepare('SELECT COUNT(*) n FROM history').get().n,n=count();
 const prior=f.page();assert.equal(prior.format,FORMAT);assert.equal(prior.rows[0].seed,'Retained alpha');assert.equal(prior.rows.length,n);const v=f.preview(prior);assert.deepEqual(v.selected,f.record('Retained alpha'));assert.equal(v.current.seed,'Current beta');assert.equal(a.export(),before);assert.equal(count(),n);assert.throws(()=>f.preview(prior),/selection/);
 const result=f.restore(v);assert.equal(result.layout.seed,'Retained alpha');assert.equal(result.layout.canUndo,true);assert.equal(a.wingState('Retained alpha',[3,3]),'sofa');assert.equal(count(),n+1);assert.equal(b.export(),otherBefore);assert.throws(()=>f.restore(v));assert.equal(a.undo().seed,'Current beta');assert.equal(a.export(),before);
 const old=f.preview(f.page());a.close();const reopened=f.open('default');assert.throws(()=>f.restore(old));assert.equal(reopened.export(),before);const fresh=f.preview(f.page());assert.equal(f.restore(fresh).layout.seed,'Retained alpha');
});

test('scope alias, wrong world/organization, malformed retained data, stale records/tickets, expiry and atomic rollback fail closed',t=>{
 const f=setup(t),a=f.a;const bytes=()=>JSON.stringify(a.retainedProfiles());let p=f.page();assert.throws(()=>f.preview(p,999));assert.throws(()=>f.preview(p));
 for(const invalid of [null,[],{ticket:p.ticket,id:0},{ticket:p.ticket,id:1,extra:'file://bad'},new Proxy({},{ownKeys(){assert.fail('proxy must not run');}}),Object.defineProperty({ticket:p.ticket},'id',{get(){assert.fail('getter must not run');}})])assert.throws(()=>f.session.preview('default',invalid));
 p=f.preview(f.page());a.set('a','terminal');assert.throws(()=>f.restore(p));a.undo();p=f.preview(f.page());const saved=a.db.prepare('SELECT body FROM history WHERE id=?').get(p.id).body;a.db.prepare('UPDATE history SET body=? WHERE id=?').run(JSON.stringify(f.record('Replaced entry')),p.id);assert.throws(()=>f.restore(p));a.db.prepare('UPDATE history SET body=? WHERE id=?').run(saved,p.id);
 p=f.preview(f.page());f.switch(f.b.id);assert.throws(()=>f.restore(p));assert.throws(()=>f.session.list('default'));assert.doesNotMatch(JSON.stringify(f.page()),/Retained alpha|Current beta/);f.switch('default');assert.throws(()=>f.restore(p));
 p=f.preview(f.page());f.org('organization-B');assert.throws(()=>f.restore(p));f.org('organization-A');p=f.preview(f.page());f.allow(false);assert.throws(()=>f.restore(p));f.allow(true);
 const original=process.hrtime.bigint;let now=original();process.hrtime.bigint=()=>now;try{p=f.preview(f.page());now+=60_000_000_000n;assert.throws(()=>f.restore(p));p=f.preview(f.page());now-=1n;assert.throws(()=>f.restore(p));}finally{process.hrtime.bigint=original;}
 // The actual restore transaction must rollback if scope changes after writes.
 p=f.preview(f.page());const baseline=bytes(),replace=a.replace;a.replace=function(...args){replace.apply(this,args);f.allow(false);};try{assert.throws(()=>f.restore(p));}finally{a.replace=replace;f.allow(true);}assert.equal(bytes(),baseline);
 // Alias opened on the exact same actual housing.db, including canonical path aliases.
 for(const root of [a.folder,path.join(a.folder,'.')]){p=f.preview(f.page());const alias=new LayoutStore(root);f.modules.set('alias',{layout:alias});try{assert.throws(()=>f.restore(p));assert.throws(()=>f.page());}finally{alias.close();f.modules.delete('alias');}assert.equal(bytes(),baseline);}
 const link=path.join(tempDir('layout-alias-'),'alias');fs.symlinkSync(a.folder,link,process.platform==='win32'?'junction':'dir');const alias=new LayoutStore(link);f.modules.set('alias',{layout:alias});try{assert.throws(()=>f.page());}finally{alias.close();f.modules.delete('alias');}
 const hardlink=path.join(tempDir('layout-link-'),'housing-copy');fs.linkSync(path.join(a.folder,'housing.db'),hardlink);try{assert.throws(()=>f.page());}finally{fs.unlinkSync(hardlink);}
 const stat=fs.lstatSync;for(const target of [a.folder,path.join(a.folder,'housing.db')]){fs.lstatSync=(p,...args)=>{const s=stat(p,...args);return p===target?Object.assign(s,{dev:undefined,ino:undefined}):s;};try{captureLayoutReadScope(a);assert.throws(()=>f.page());}finally{fs.lstatSync=stat;captureLayoutReadScope(a);}}
 const row=f.page().rows[0],bad=['{"version":1,"version":1,"seed":"a","rooms":{"a":"lamp","b":"sofa","c":"plant","d":"terminal"}}','a'.repeat(2049),Buffer.alloc(10,65),'{"version":1,"seed":"<script>","rooms":{"a":"lamp","b":"sofa","c":"plant","d":"terminal"}}'];
 for(const value of bad){a.db.prepare('UPDATE history SET body=? WHERE id=?').run(value,row.id);assert.throws(()=>f.page());a.db.prepare('UPDATE history SET body=? WHERE id=?').run(saved,row.id);}
 assert.equal(bytes(),baseline);for(let i=0;i<15;i++)a.seed('Layout '+i);assert.equal(f.page().rows.length,12);assert.equal(f.preview(f.page()).selected.seed,'Layout 13');
});

test('real mounted Station Layout Studio profile preview explicit restore, stale callbacks, world/Stop and native scope',async t=>{
 keepGlobals(t,'window','document');const f=setup(t),{window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
 let update,hold=null,release,forge=null;const calls=[];
 const call=async(name,...args)=>{calls.push(name);const layout=f.modules.get(f.worlds.activeId).layout;if(name==='summary')return {worldId:f.worlds.activeId,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:f.worlds.active.isPaused(),layout:layout.state()};if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};if(name==='cinematicGet')return {opening:false};if(name==='layoutState')return layout.state();if(name==='pause'){f.session.clear();return f.worlds.active.pause(args[0]);}if(!f.api[name])throw Error('Unavailable');let r=f.api[name](...args);if(forge&&name==='layoutProfilePreview')r=forge(r);if(name===hold)return new Promise(resolve=>release=()=>resolve(r));return r;};
 window.mall={call,scopedCall:(_world,...args)=>call(...args),onUpdate:fn=>update=fn,onHarness(){}};
 await import('../src/ui/app.mjs?workspace-profiles');const panel=document.getElementById('panel'),host=()=>panel.querySelector('[aria-label="Retained workspace profiles"]'),button=(label,where=host())=>[...where.querySelectorAll('button')].find(x=>x.textContent.startsWith(label));
 const launch=async()=>{document.getElementById('desktop-open').click();(await until(()=>panel.querySelector('[data-launch-app="layout"]'),'launcher')).click();return until(host,'layout studio');};
 let view=await launch();const read=async()=>{button('Read retained',view).click();return until(()=>button('Preview retained profile',view),'retained row');};const choose=async()=>{(await read()).click();return until(()=>button('Restore this workspace',view),'restore confirmation');};
 const before=f.a.export();assert(!calls.includes('layoutProfilesList'));let restore=await choose();assert.match(view.textContent,/Current beta.*Retained alpha/);assert.equal(f.a.export(),before);restore.click();await until(()=>f.a.current().seed==='Retained alpha','restore actual');await until(()=>host()&&host()!==view,'refresh');assert.equal(f.a.state().canUndo,true);f.a.undo();view=await launch();
 const dialog=document.getElementById('finder-dialog'),input=document.getElementById('finder-query');dialog.showModal=()=>dialog.open=true;dialog.close=()=>dialog.open=false;const reopen=()=>{document.getElementById('finder-open').click();input.value='>FIT';input.dispatchEvent(new window.Event('input'));input.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));};
 hold='layoutProfilePreview';release=null;const old=await read();old.click();await until(()=>release,'held preview');reopen();const prior=view;view=await until(()=>host()&&host()!==prior&&host(),'same route reopen');release();await new Promise(r=>setTimeout(r,20));assert.equal(button('Restore this workspace',view),undefined);const n=calls.filter(x=>x==='layoutProfilePreview').length;old.click();assert.equal(calls.filter(x=>x==='layoutProfilePreview').length,n);hold=null;
 forge=r=>({...r,worldId:'wrong'});(await read()).click();await until(()=>view.textContent.includes('unavailable or changed'),'forged denied');assert.equal(button('Restore this workspace',view),undefined);forge=null;
 restore=await choose();const callsBefore=calls.filter(x=>x==='layoutProfileRestore').length;document.getElementById('stop').click();restore.click();await new Promise(r=>setTimeout(r,40));assert.equal(calls.filter(x=>x==='layoutProfileRestore').length,callsBefore);assert.equal(f.a.export(),before);view=await launch();
 hold='layoutProfilesList';release=null;button('Read retained',view).click();await until(()=>release,'held list');f.switch(f.b.id);await update();release();await new Promise(r=>setTimeout(r,20));assert.equal(view.isConnected,false);assert.equal(f.a.export(),before);f.switch('default');
 const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8'),start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start),win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};let handler,bridge;
 vm.runInNewContext(main.slice(start,end+6),{api:f.api,win,worlds:f.worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});vm.runInNewContext(fs.readFileSync(new URL('../src/desktop/preload.js',import.meta.url),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await assert.rejects(bridge.call('layoutProfilesList','default'),/active world changed/);const page=await bridge.scopedCall('default','layoutProfilesList','default'),args=['default',{ticket:page.ticket,id:page.rows[0].id}];await assert.rejects(bridge.scopedCall(f.b.id,'layoutProfilePreview',...args));const v=await bridge.scopedCall('default','layoutProfilePreview',...args);await assert.rejects(bridge.call('layoutProfileRestore','default',{ticket:v.ticket,id:v.id}));assert.equal((await handler({sender:win.webContents,senderFrame:{}},'layoutProfileRestore',['default',{ticket:v.ticket,id:v.id}],'default')).error,'Invalid sender.');assert.equal((await bridge.scopedCall('default','layoutProfileRestore','default',{ticket:v.ticket,id:v.id})).layout.seed,'Retained alpha');
});

test('consumed ticket lease remains valid throughout SQL preview and atomic restore, expires at boundary and rollback permits a fresh review',t=>{
 const f=setup(t),a=f.a,real=process.hrtime.bigint,lease=60_000_000_000n;let now=real();process.hrtime.bigint=()=>now;
 const snapshot=()=>JSON.stringify(a.retainedProfiles()),baseline=snapshot();
 try{
  for(const change of [1n,-1n]){
   // At exactly deadline, even a completed read cannot mint a new preview.
   const p=f.page();now+=lease-1n;const read=a.retainedProfiles;a.retainedProfiles=function(){const r=read.call(this);now+=change;return r;};
   try{assert.throws(()=>f.preview(p),/selection/);}finally{a.retainedProfiles=read;}assert.equal(snapshot(),baseline);assert.throws(()=>f.preview(p));
   const v=f.preview(f.page());now+=lease-1n;const replace=a.replace;a.replace=function(...args){replace.apply(this,args);now+=change;};
   try{assert.throws(()=>f.restore(v),/selection/);}finally{a.replace=replace;}assert.equal(snapshot(),baseline);assert.throws(()=>f.restore(v));
  }
  const fresh=f.preview(f.page());now+=lease-1n;assert.equal(f.restore(fresh).layout.seed,'Retained alpha');assert.equal(a.undo().seed,'Current beta');assert.equal(snapshot(),baseline);
 }finally{process.hrtime.bigint=real;}
});
