import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {HarnessHub} from '../src/harness/desktop.js';
import storyboard from '../src/harness/storyboard-export.js';
import comparison from '../src/harness/storyboard-comparison.js';
import {validStoryboardComparison} from '../src/ui/storyboard-comparison-panel.mjs';
const one={durationMs:1000,shot:'Wide',action:'PRIVATE_SAVED_ACTION',sound:'PRIVATE_SAVED_SOUND'},two={durationMs:2000,shot:'Close',action:'Historic',sound:''};
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-creative-'))),other=path.join(root,'other');fs.mkdirSync(other);
 let world={id:'one',root,paused:true},confirms=0;
 const hub=new HarnessHub({chat:()=>assert.fail('No inference'),confirmStoryboardExport:async()=>{confirms++;return true;}}),api=hub.actions(()=>world);
 t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
 const p=api.harnessProjectCreate({name:'Creative project'}),h=hub.worlds.get('one').harness,src={projectId:p.id,title:'Original',scenes:[one,two]},draft={projectId:p.id,title:'Revision',scenes:[{...one,durationMs:1500,shot:'Medium',action:'New action'},two,{...one,durationMs:4000}]};
 const saved=storyboard.preview(h,src);storyboard.save(h,saved);
 return {root,other,hub,api,h,p,saved,src,draft,file:path.join(p.workspace,'storyboard.json'),switchWorld(v){world=v;},confirms:()=>confirms};
}
test('actual retained canonical source against explicit draft, positional fields, restart and no mutation',t=>{
 const f=fixture(t),{api,h,draft,file,saved,src}=f,before=h.events.list({limit:1000}),changes=h.get('SELECT total_changes() n').n;
 let v=api.harnessStoryboardList(),r=api.harnessStoryboardCompare('one',v.scope,draft);
 assert.equal(r.prior.sha256,saved.sha256);assert.equal(r.draft.sha256,storyboard.preview(h,draft).sha256);
 assert.deepEqual(r.rows,[{position:1,status:'changed',fields:['durationMs','shot','action'],priorDurationMs:1000,draftDurationMs:1500},{position:2,status:'unchanged',fields:[],priorDurationMs:2000,draftDurationMs:2000},{position:3,status:'added-position',fields:[],priorDurationMs:null,draftDurationMs:4000}]);
 assert.equal(r.titleChanged,true);assert.equal(validStoryboardComparison(r,'one',v.scope,draft),true);
 const short={...src,scenes:[one]};assert.equal(api.harnessStoryboardCompare('one',v.scope,short).rows[1].status,'removed-position');
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_SAVED|Original|New action|Creative project|workspace/);
 assert.equal(fs.readFileSync(file,'utf8'),saved.text);assert.deepEqual(h.events.list({limit:1000}),before);assert.equal(h.get('SELECT total_changes() n').n,changes);assert.equal(f.confirms(),0);
 const old=v.scope;f.hub.close('one');f.hub.open('one',f.root,{paused:true});v=api.harnessStoryboardList();assert.notEqual(v.scope,old);
 assert.throws(()=>api.harnessStoryboardCompare('one',old,draft));r=api.harnessStoryboardCompare('one',v.scope,draft);assert.equal(r.prior.sha256,saved.sha256);
 assert.equal(fs.readFileSync(file,'utf8'),saved.text);
});
test('rejects malformed passive input, missing/foreign/alias scope and changed, noncanonical or unsafe source',t=>{
 const f=fixture(t),{api,h,draft,file,saved}=f,v=api.harnessStoryboardList();const run=x=>api.harnessStoryboardCompare('one',v.scope,x);
 let getters=0;const getter={...draft};Object.defineProperty(getter,'title',{enumerable:true,get(){getters++;return 'x';}});
 const sparse=[one,,two],extra=[one];extra.x=true;
 for(const bad of [null,{...draft,filename:'storyboard.json'},getter,new Proxy(draft,{get(){getters++;return null}}),{...draft,scenes:sparse},{...draft,scenes:extra},{...draft,scenes:Array(51).fill(one)},{...draft,scenes:[{...one,sound:'<img>'}]},{...draft,projectId:'foreign'}])assert.throws(()=>run(bad));
 assert.equal(getters,0);
 const another=api.harnessProjectCreate({name:'Empty project'});assert.throws(()=>run({...draft,projectId:another.id}));
 f.switchWorld({id:'other',root:f.other,paused:true});assert.throws(()=>run(draft));assert.equal(fs.existsSync(path.join(f.other,'harness')),false);
 f.switchWorld({id:'one',root:f.root,paused:true});f.hub.open('alias',f.root,{paused:true});assert.throws(()=>run(draft));f.hub.close('alias');assert.equal(run(draft).prior.sha256,saved.sha256);
 fs.writeFileSync(file,saved.text.replace('"number": 1','"number": 99'));assert.throws(()=>run(draft));
 fs.writeFileSync(file,saved.text);let count=0;
 assert.throws(()=>comparison.compare(h,draft,()=>{if(++count===2)fs.writeFileSync(file,saved.text.replace('Original','Altered'));}),/unavailable or changed/);
 fs.writeFileSync(file,saved.text);const linked=path.join(f.root,'linked');fs.linkSync(file,linked);assert.throws(()=>run(draft));fs.unlinkSync(linked);
 assert.equal(run(draft).prior.sha256,saved.sha256);fs.unlinkSync(file);assert.throws(()=>run(draft));
});
test('malformed report projection refuses foreign project, field ordering, impossible count/timing or raw data',t=>{
 const f=fixture(t),v=f.api.harnessStoryboardList(),r=f.api.harnessStoryboardCompare('one',v.scope,f.draft),valid=x=>validStoryboardComparison(x,'one',v.scope,f.draft);
 assert.ok(valid(r));
 for(const bad of [{...r,projectId:'foreign'},{...r,scope:'foreign'},{...r,savedText:'private'},{...r,draft:{...r.draft,durationMs:1}},{...r,rows:[{...r.rows[0],fields:['action','durationMs']},...r.rows.slice(1)]},{...r,rows:[{...r.rows[0],priorDurationMs:999},...r.rows.slice(1)]},{...r,rows:[{...r.rows[0],status:'unchanged'},...r.rows.slice(1)]},{...r,rows:[{...r.rows[0],priorDurationMs:null},...r.rows.slice(1)]},{...r,rows:[{...r.rows[0],raw:'private'},...r.rows.slice(1)]}])assert.equal(valid(bad),false);
});
