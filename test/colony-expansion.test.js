'use strict';
const {test}=require('node:test'), a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {mkdtempSync,rmSync}=require('node:fs');
const {join}=require('node:path'), {tmpdir}=require('node:os');
const {generateWing,ColonyExpansion}=require('../src/core/colony-expansion');
const {parseHTML}=require('linkedom');
test('deterministic wings: both thresholds and all six doors are joined across directions and blocks',()=>{
  const signatures=new Set();
  for(const side of 'NESW')for(const block of [0,1,8,4095])for(const seed of ['after-hours','other']){
    const w=generateWing(seed,side,block);
    a.deepEqual(w,generateWing(seed,side,block));
    signatures.add(w.tiles.join(''));
    a.equal(w.tiles.length,32);a.ok(w.tiles.every(r=>r.length===32));
    const queue=[w.back],seen=new Set();
    while(queue.length){
      const [x,y]=queue.pop(),k=x+':'+y;
      if(seen.has(k)||!w.tiles[y]?.[x]||w.tiles[y][x]==='#')continue;
      seen.add(k);queue.push([x-1,y],[x+1,y],[x,y-1],[x,y+1]);
    }
    a.ok(seen.has(w.out.join(':')));
    for(const r of w.rooms){a.ok(seen.has(r.door.join(':')));a.ok(seen.has(r.x+':'+r.y));}
  }
  a.ok(signatures.size>24);a.throws(()=>generateWing('a','bad',0));a.throws(()=>generateWing('a','N',4096));
});
test('SQLite restart preserves survey, placement and return routes without polluting adjacent blocks or seeds',()=>{
  const tmp=mkdtempSync(join(tmpdir(),'liminal-expansion-'));const file=join(tmp,'colony.db');
  let db=new DatabaseSync(file);
  try{
    let wing=new ColonyExpansion(db);
    const outside={side:'N',block:0};
    const visit=wing.change('alpha',{...outside,action:'visit'});
    const build={...outside,action:'build',room:2,name:'June’s Lab',use:0};
    a.throws(()=>wing.change('alpha',build),/Survey/);
    wing.change('alpha',{...outside,action:'discover',room:2});
    a.throws(()=>wing.change('alpha',{...build,path:'../unsafe'}),/gate action/);
    wing.change('alpha',build);
    wing.change('alpha',{action:'visit',side:'N',block:1});
    db.close();db=new DatabaseSync(file);wing=new ColonyExpansion(db);
    const again=wing.open('alpha','N',0);
    a.deepEqual(again.tiles,visit.tiles);
    a.deepEqual(again.back,visit.back);
    a.equal(again.rooms[2].name,build.name);a.equal(again.rooms[2].use,0);
    a.equal(wing.open('other','N',0).visited,false);
    a.equal(wing.open('alpha','E',0).visited,false);
    a.equal(wing.open('alpha','N',1).rooms[2].use,null);
  }finally{db.close();rmSync(tmp,{recursive:true,force:true});}
});
test('the wing panel renders a real block, advances and returns without invoking a project action',async()=>{
  const {document}=parseHTML('<html><body></body></html>');
  const prev=global.document;global.document=document;
  const db=new DatabaseSync(':memory:'), store=new ColonyExpansion(db), requested=[];
  const node=(tag,body,attrs={})=>{const e=document.createElement(tag);if(body)e.textContent=body;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
  const button=(label,action,_primary,disabled)=>{const el=node('button',label);el.onclick=action;el.disabled=!!disabled;return el;};
  const section=(...children)=>{const el=node('div');el.append(...children);return el;};
  try{
    const {expansionPanel}=await import('../src/ui/expansion-panel.mjs');
    const view=await expansionPanel({node,button,box:section,row:section,text:(x)=>node('p',x),say:(m)=>{if(m)a.fail(m);},expansion:{side:'S',station:'hypernet'},
      go:(id)=>requested.push(id),call:(method,input)=>{a.equal(method,'expansionChange');return store.change('seed',input);}});
    document.body.append(view);
    a.match(view.textContent,/Lower Concourse · block 1/);
    await [...view.querySelectorAll('button')].find(b=>b.textContent==='Explore outward').onclick();
    a.match(view.textContent,/Lower Concourse · block 2/);
    await [...view.querySelectorAll('button')].find(b=>b.textContent==='Survey door 1').onclick();
    a.match(view.textContent,/Landmark · Flooded food court/);
    await [...view.querySelectorAll('button')].find(b=>b.textContent==='Return to station').onclick();
    a.deepEqual(requested,['hypernet']);
  }finally{db.close();global.document=prev;}
});
