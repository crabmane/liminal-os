'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {fixture}=require('./amd-gpu-fixture');
const {createAmdGpuBusyAction,DEADLINE_MS}=require('../src/core/amd-gpu-busy');
const stamp='2026-12-25T07:00:00.000Z';
const unavailable={status:'unavailable'};
const scope=()=>({organizationId:'private-org',worldId:'private-world',owner:{},instance:{}});
const linuxOnly={skip:process.platform!=='linux'};
function action(f,extra={}){const s=scope();return createAmdGpuBusyAction({platform:'linux',io:f.io,current:()=>s,wall:()=>Date.parse(stamp),...extra});}
function vram(f,card,total,used){
 const put=(name,value)=>{const p=path.join(card.device,name);if(value!==null){fs.writeFileSync(p,value);fs.chmodSync(p,0o444);}return p;};
 const t=put('mem_info_vram_total',total),u=put('mem_info_vram_used',used);
 return {t,u,vt:f.virtual(t),vu:f.virtual(u)};
}
const until=async fn=>{for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,2));}assert.fail('operation unsettled');};

test('distinct zero-argument VRAM action unavailable outside Linux before scope or I/O',async()=>{
 const a=createAmdGpuBusyAction({platform:'darwin',current:()=>assert.fail('scope'),io:new Proxy({},{get(){assert.fail('io');}})});
 assert.throws(()=>a.readVram('/sys/devices/anything'),/no arguments/);
 assert.deepEqual(await a.readVram(),unavailable);
});

test('real descriptor fixture reads two fixed fields per supported device, preserving exact u64 decimal bytes and old busy result',linuxOnly,async()=>{
 const f=fixture();
 const c=f.card(0,'17\n'),v0=vram(f,c,'8589934592\n','0\n');
 const v2=vram(f,f.card(2,'73\n'),'18446744073709551615\n','9007199254740993\n');
 const other=vram(f,f.card(1,'private\n',{driver:'i915'}),'secret\n','secret\n');
 f.card(7,null);
 const a=action(f);
 assert.equal(f.probes.length,0);
 assert.throws(()=>a.readVram({path:'other',kind:'busy'}),/no arguments/);
 const result=await a.readVram();
 assert.deepEqual(result,{status:'measured',measuredAt:stamp,readings:[{totalBytes:'8589934592',usedBytes:'0'},{totalBytes:'18446744073709551615',usedBytes:'9007199254740993'}]});
 assert.deepEqual(f.opens,[v0.vt,v0.vu,v2.vt,v2.vu]);assert.deepEqual(f.closes,f.opens);
 assert(!f.opens.includes(other.vt));assert(!f.opens.includes(c.virtualAttr));
 assert.doesNotMatch(JSON.stringify(result),/private|\/sys|card|mem_info|pci/);
 assert(f.reads.every(r=>r.length<=22));
 assert.deepEqual(await a.read(),{status:'measured',measuredAt:stamp,readings:[17,73]});
});

test('missing pair, zero capacity, used over total, malformed/overflow/multiline/non-ASCII fail closed without partial rows',linuxOnly,async()=>{
 for(const pair of [
   [null,'1\n'],['9\n',null],['0\n','0\n'],['8\n','9\n'],['01\n','0\n'],
   ['18446744073709551616\n','0\n'],['9\n','00\n'],['9\n','1\n\n'],['9\n','1\r\n'],
   ['9\n','-1\n'],['9\n',' 1\n'],['9\n','1'],['9\n','1\nX'],
   ['9\n',Buffer.from([0xb1,0x0a])],['9\n','1'.repeat(999)+'\n']
 ]){
   const f=fixture();vram(f,f.card(0),'9\n','1\n');vram(f,f.card(1),...pair);
   assert.deepEqual(await action(f).readVram(),unavailable);
   assert.equal(f.opens.length,f.closes.length);assert(f.reads.every(r=>r.length<=22));
 }
 const f=fixture();f.card(0);assert.deepEqual(await action(f).readVram(),unavailable);assert.equal(f.opens.length,0);
});

test('symlink/hardlink/writable/denied data and changed device identity between counters refuse',linuxOnly,async()=>{
 for(const edit of [
    (f,c,v)=>{fs.unlinkSync(v.u);fs.symlinkSync(c.attr,v.u);},
    (f,c,v)=>{fs.linkSync(v.u,path.join(f.root,'alias'));},
    (_f,_c,v)=>fs.chmodSync(v.u,0o644),
    (f,_c,v)=>{f.overrides.lstat=p=>{if(p===v.vu)throw Object.assign(Error('private'),{code:'EACCES'});};}
 ]){
    const f=fixture(),c=f.card(0),v=vram(f,c,'100\n','30\n');edit(f,c,v);
    assert.deepEqual(await action(f).readVram(),unavailable);
    assert(!f.opens.includes(v.vu));assert.equal(f.opens.length,f.closes.length);
 }
 const f=fixture(),c=f.card(0),v=vram(f,c,'100\n','30\n');
 f.overrides.beforeOpen=p=>{if(p===v.vu){fs.renameSync(c.realCard,c.realCard+'.old');fs.cpSync(c.realCard+'.old',c.realCard,{recursive:true,verbatimSymlinks:true});}};
 assert.deepEqual(await action(f).readVram(),unavailable);
 assert.equal(f.reads.filter(x=>x.path===v.vu).length,0);
 assert.equal(f.opens.length,f.closes.length);
});

test('one shared lease across busy and VRAM; deadline/Stop All retain cleanup and prevent remaining attributes',linuxOnly,async()=>{
 for(const mode of ['deadline','clear','scope']){
   const f=fixture(),v=vram(f,f.card(0),'100\n','30\n');let release,timer,now=100,selected=scope();
   f.overrides.beforeRead=()=>new Promise(r=>release=r);
   const a=action(f,{current:()=>selected,mono:()=>now,schedule:(fn,ms)=>{assert.equal(ms,DEADLINE_MS);timer=fn;return 1;},unschedule:()=>{}});
   const p=a.readVram();await until(()=>release);
   assert.deepEqual(await a.read(),unavailable);assert.deepEqual(await a.readVram(),unavailable);
   if(mode==='deadline'){now+=DEADLINE_MS;timer();}
   else if(mode==='clear')a.clear();
   else{selected={...selected,instance:{}};release();await p;}
   if(mode!=='scope'){
      assert.deepEqual(await p,unavailable);assert.equal(a.observeCleanup().pending,true);
      assert.deepEqual(await a.read(),unavailable);release();
   }
   await until(()=>!a.observeCleanup().active&&!a.observeCleanup().pending);
   assert.deepEqual(await p,unavailable);assert.deepEqual(f.opens,[v.vt]);assert.equal(f.closes.length,1);assert.equal(f.reads.length,1);
 }
});

test('blocked admission and sticky cleanup never confer later read authority',linuxOnly,async()=>{
 const f=fixture();vram(f,f.card(0),'100\n','30\n');const s=scope();let now=100;
 const a=action(f,{current:()=>{now+=DEADLINE_MS;return s;},mono:()=>now});
 assert.deepEqual(await a.readVram(),unavailable);assert.deepEqual(f.probes,[]);
 f.overrides.closeFailure=true;
 const b=action(f);assert.deepEqual(await b.readVram(),unavailable);
 assert.deepEqual(b.observeCleanup(),{active:false,pending:false,failed:true});
 assert.deepEqual(await b.read(),unavailable);assert.deepEqual(await b.readVram(),unavailable);
});
