import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import display from '../src/core/display.js';
import native from '../src/desktop/display-appearance-reconcile.js';
import {reconcileAppearance} from '../src/core/appearance-reconcile.mjs';
import {TTL} from '../src/desktop/display-power-profile.js';
import {tempDir} from './tempdir.js';
const {createAppearanceReconcileReview}=native;
const base=display.appearanceText(display.normalize({aesthetic:'classic',districtAesthetics:{mall:'rain-archive'}}));
const A={aesthetic:'frutiger-aero',districtAesthetics:{mall:'rain-archive'}},B={aesthetic:'classic',districtAesthetics:{archive:'midnight-ballroom'}};
function fixture(initial={}){
 const root=fs.realpathSync(tempDir('appearance-reconcile-')),file=path.join(root,display.FILE);
 let shown=display.save(root,initial),scope='world-a',clock=0n,writes=0,publishes=0,ignore=false,hook=null;
 const view=()=>({prefs:shown,appearance:display.appearanceText(shown),gpu:{drawing:true}});
 const make=()=>createAppearanceReconcileReview({root,prefs:()=>shown,scope:()=>{hook?.();return scope;},now:()=>clock,write:(next,beforeReplace)=>{writes++;return ignore?next:display.save(root,next,beforeReplace);},publish:next=>{publishes++;shown=next;return view();}});
 let c=make();
 return {root,file,view,controller:()=>c,ordinary:change=>{c.clear();shown=display.save(root,display.merge(shown,change));},reload:()=>{shown=display.load(root);c=make();},clock:v=>clock=v,scope:v=>scope=v,ignore:v=>ignore=v,hook:v=>hook=v,writes:()=>writes,publishes:()=>publishes};
}
const review=(f,incoming)=>f.controller().review({base,incoming});
test('two real saved profiles reconcile disjoint global/district/absent changes both directions, preserve independent other settings through reopen',()=>{
 const a=fixture({...A,motion:'reduce',gpu:'off',scale:150,desktopPins:['hr'],appearanceLibrary:[{label:'Saved',text:base}],sound:{on:true,volume:30},powerProfile:{version:1,previous:{motion:'full',effects:'balanced',idleMinutes:5}}});
 const b=fixture({...B,motion:'full',lighting:'night',scale:125,desktopPins:['notes'],sound:{on:false,volume:80}});
 const a0=a.view(),b0=b.view(),aBytes=fs.readFileSync(a.file),bBytes=fs.readFileSync(b.file);
 const p=review(a,b0.appearance);assert.ok(p.ticket);assert.deepEqual(fs.readFileSync(a.file),aBytes);assert.deepEqual(fs.readFileSync(b.file),bBytes);
 assert.equal(a.controller().apply(p.ticket).appearance,p.merged);assert.throws(()=>a.controller().apply(p.ticket));
 a.reload();assert.equal(a.view().appearance,p.merged);assert.deepEqual({...a.view().prefs,aesthetic:a0.prefs.aesthetic,districtAesthetics:a0.prefs.districtAesthetics},a0.prefs);
 assert.deepEqual(display.parseAppearance(p.merged).profile,{schema:1,aesthetic:'frutiger-aero',districtAesthetics:{archive:'midnight-ballroom'}});
 const reverse=review(b,a.view().appearance);assert.ok(reverse.ticket);assert.equal(b.controller().apply(reverse.ticket).appearance,p.merged);b.reload();assert.equal(b.view().appearance,a.view().appearance);
 assert.deepEqual({...b.view().prefs,aesthetic:b0.prefs.aesthetic,districtAesthetics:b0.prefs.districtAesthetics},b0.prefs);
 assert.equal(review(b,a.view().appearance).ticket,null);assert.equal(b.writes(),1);assert.equal(a.writes(),1);
});
test('same field conflicting divergence refuses all writes, equal changes/noop and canonical data bounds',()=>{
 const a=fixture(A),c=a.controller(),before=fs.readFileSync(a.file);
 const different=display.appearanceText(display.normalize({...A,aesthetic:'bossa-nova-lounge',districtAesthetics:{archive:'classic'}}));
 const p=review(a,different);assert.equal(p.ticket,null);assert.equal(p.merged,null);assert.equal(p.rows.find(x=>x.field==='global').conflict,true);assert.throws(()=>c.apply(p.ticket));
 assert.equal(review(a,a.view().appearance).ticket,null);
 const incoming=display.appearanceText(display.normalize(B));
 let traps=0;const proxy=new Proxy({base,incoming},{ownKeys(){traps++;throw Error();}}),getter={base,incoming};Object.defineProperty(getter,'base',{get(){traps++;return base;},enumerable:true});
 for(const q of [null,proxy,getter,{base,incoming,extra:1},{base:base.replace('"schema": 1','"schema": 1, "schema": 1'),incoming},{base,incoming:'x'.repeat(4097)},{base,incoming:incoming.replace('classic','unknown')},{base,incoming:incoming.replace('archive','../secret')},{base,incoming:'{"schema":1,"aesthetic":"classic","districtAesthetics":{}}'}])assert.throws(()=>c.review(q));
 assert.equal(traps,0);assert.deepEqual(fs.readFileSync(a.file),before);assert.equal(a.writes(),0);
 // Exact equal/unchanged/removed override and disjoint rules in every field.
 const v=reconcileAppearance(base,a.view().appearance,incoming,display.AESTHETIC_DISTRICTS,display.CHOICES.aesthetic);assert.equal(v.rows.length,13);assert.equal(v.rows.find(x=>x.field==='mall').merged,null);
});
test('stale scope, expiry, same-profile ABA, external file changes and ignored writes refuse without false publication',()=>{
 const a=fixture(A),c=a.controller(),incoming=display.appearanceText(display.normalize(B)),before=fs.readFileSync(a.file);
 let p=review(a,incoming);a.clock(TTL);assert.throws(()=>c.apply(p.ticket));a.clock(TTL+1n);
 p=review(a,incoming);assert.equal(c.cancel(p.ticket),true);assert.throws(()=>c.apply(p.ticket));
 p=review(a,incoming);a.scope('world-b');assert.throws(()=>c.apply(p.ticket));a.scope('world-a');
 p=review(a,incoming);a.ordinary({aesthetic:'classic'});a.ordinary({aesthetic:'frutiger-aero'});assert.throws(()=>c.apply(p.ticket));
 p=review(a,incoming);fs.writeFileSync(a.file,JSON.stringify({...JSON.parse(before),unknown:'NOT OUR SETTING'},null,2)+'\n');assert.throws(()=>c.apply(p.ticket));assert.match(fs.readFileSync(a.file,'utf8'),/NOT OUR SETTING/);assert.throws(()=>review(a,incoming));
 fs.writeFileSync(a.file,before);a.reload();p=review(a,incoming);a.ignore(true);assert.throws(()=>a.controller().apply(p.ticket));assert.equal(a.publishes(),0);assert.deepEqual(fs.readFileSync(a.file),before);
 a.ignore(false);p=review(a,incoming);const rename=fs.renameSync;fs.renameSync=()=>{};try{assert.throws(()=>a.controller().apply(p.ticket));}finally{fs.renameSync=rename;}
 assert.equal(a.publishes(),0);assert.deepEqual(fs.readFileSync(a.file),before);assert.deepEqual(fs.readdirSync(a.root),[display.FILE]);
 // External change induced during the actual temp-file write: refusal
 // preserves the changed target rather than silently overwriting it.
 p=review(a,incoming);const sync=fs.fsyncSync,external=Buffer.from(JSON.stringify({...JSON.parse(before),lighting:'day'},null,2)+'\n');
 fs.fsyncSync=function(fd){sync.call(this,fd);fs.writeFileSync(a.file,external);};
 try{assert.throws(()=>a.controller().apply(p.ticket));}finally{fs.fsyncSync=sync;}
 assert.deepEqual(fs.readFileSync(a.file),external);assert.equal(a.publishes(),0);fs.writeFileSync(a.file,before);a.reload();
 p=review(a,incoming);a.hook(()=>a.controller().clear());assert.throws(()=>a.controller().apply(p.ticket));a.hook(null);assert.equal(a.publishes(),0);assert.deepEqual(fs.readFileSync(a.file),before);
});
