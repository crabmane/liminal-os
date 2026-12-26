'use strict';
// Real disposable SQLite owner report, not invented Godot data.
const {HarnessHub}=require('../../../src/harness/desktop');
const hub=new HarnessHub();
const world={id:'private-fixture-time-owner-world',root:process.argv[2],paused:true};
const api=hub.actions(()=>world);
try{
 let now=Date.UTC(2026,11,25,12);
 const h=hub.open(world.id,world.root,{paused:true}).harness;h.now=()=>now;
 const p=api.harnessProjectCreate({name:'Private fixture project name'});
 const view=()=>api.harnessTimeTracker();
 const preview=()=>{const r=view();return api.harnessTimeTrackerPortable(r.worldId,r.scope,r.revision).body;};
 const op=input=>{const r=view();return api.harnessTimeTrackerChange(r.worldId,r.scope,{...input,expectedRevision:r.revision});};
 const empty=preview();
 let r=op({op:'start',projectId:p.id});now+=12345;op({op:'stop',id:r.active.id});
 r=op({op:'start',projectId:p.id});now+=500;op({op:'interrupt',id:r.active.id});
 r=op({op:'start',projectId:p.id});now+=3000;
 const historical=preview();
 op({op:'interrupt',id:r.active.id});
 const interrupted=preview();
 // Independent highest aggregate from actual 100 stopped records in another
 // disposable Harness, each within the existing exact 24-hour limit.
 const another={id:'other-fixture',root:world.root+'-cap',paused:true};
 const second=new HarnessHub(),two=second.actions(()=>another);
 try{
   const other=second.open(another.id,another.root,{paused:true}).harness;let clock=Date.UTC(2026,0,1);other.now=()=>clock;
   for(let i=0;i<100;i++){
     let r=two.harnessTimeTracker();r=two.harnessTimeTrackerChange(r.worldId,r.scope,{op:'start',projectId:null,expectedRevision:r.revision});
     clock+=86400000;two.harnessTimeTrackerChange(r.worldId,r.scope,{op:'stop',id:r.active.id,expectedRevision:r.revision});
   }
   const v=two.harnessTimeTracker();
   const maximum=two.harnessTimeTrackerPortable(v.worldId,v.scope,v.revision).body;
   console.log(JSON.stringify([empty,historical,interrupted,maximum]));
 }finally{second.closeAll();}
}finally{hub.closeAll();}
