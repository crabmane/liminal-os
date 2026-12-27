'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {OrganizationRegistry}=require('../src/core/organizations'),{Harness}=require('../src/harness'),{tempDir}=require('./tempdir');
const {prepareResourceUsageClient}=require('../src/core/mcp-resource-client');
const {TOOL}=require('../src/core/mcp-resource-usage');
const reported={steps:1,tokensIn:23,tokensOut:4},estimated={steps:1,tokensIn:5,tokensOut:6};
const expected={format:'liminal-organization-resource-usage/1',edition:'electron',scope:'selected-original-world',reported,estimated,scriptedSteps:1,unknownSteps:1,omittedModelSteps:0,inspectedSteps:4,olderHistoryOmitted:false,apiCost:null};
function setup(){
 const base=path.join(tempDir('resource-mcp-client-'),'profile'),registry=new OrganizationRegistry(base);
 const a=registry.create({name:'Private alpha'}),b=registry.create({name:'Private beta'}),worldId='original',instance={},owner={};
 const files=[];
 for(const org of [a,b]){
  const dir=path.join(registry.profileFor(org.id),'harness'),h=new Harness(dir);
  try{
   const row=(tokensIn,tokensOut,estimated,provider='ollama')=>h.events.append('step.model',{model:'private-model',provider,tokensIn,tokensOut,estimated,seq:1,ms:1,toolCalls:0});
   row(org===a?23:91,4,false);row(5,6,true);row(0,0,false,'scripted');row(9,9,false,'unknown');
  }finally{h.close();}
  files.push(path.join(dir,'harness.db'));
 }
 registry.select(a.id);
 let current={base,organizationId:a.id,worldId,instance,owner},allowed=true;
 return {base,registry,a,b,files,scope:()=>current,canProceed:()=>allowed,change:x=>{current={...current,...x};},block:()=>{allowed=false;}};
}
const approve=p=>({approved:true,approvedLocalResourceMcp:true,fingerprint:p.fingerprint});
test('actual bundled child only after exact distinct one-use approval; selected original ledger and DB bytes unchanged',async()=>{
 const f=setup(),before=f.files.map(x=>fs.readFileSync(x));let starts=0,exited=false;
 const spawnImpl=(exe,args,options)=>{
  starts++;assert.equal(exe,process.execPath);assert.deepEqual(args,[path.resolve(__dirname,'../scripts/mcp-receipts.js'),'--organization-resource-usage',f.base,f.a.id]);
  assert.equal(options.shell,false);assert.deepEqual(options.stdio,['pipe','pipe','ignore']);assert(Object.keys(options.env).every(k=>['SystemRoot','ELECTRON_RUN_AS_NODE'].includes(k)));
  const c=spawn(exe,args,options);c.once('close',()=>{exited=true;});return c;
 };
 f.change({worldId:'active-child'});
 let p=prepareResourceUsageClient({...f,spawnImpl});assert.equal(starts,0);assert.equal(p.review.scope,'selected-original-world');assert.equal(p.review.worldId,'active-child');assert(!Object.hasOwn(p.review,'base'));
 await assert.rejects(p.run({approved:true,fingerprint:p.fingerprint}));assert.equal(starts,0);
 await assert.rejects(p.run(approve(p)));assert.equal(starts,0);
 p=prepareResourceUsageClient({...f,spawnImpl});assert.deepEqual(await p.run(approve(p)),expected);assert(exited);assert.equal(starts,1);
 await assert.rejects(p.run(approve(p)));assert.equal(starts,1);
 assert.deepEqual(f.files.map(x=>fs.readFileSync(x)),before);
});
test('reselection/replacement, owner change, paused permission or cancellation before spawn refuse',async()=>{
 const f=setup();let starts=0;const spawnImpl=()=>{starts++;throw Error('not reachable');};
 let p=prepareResourceUsageClient({...f,spawnImpl});f.registry.select(f.b.id);f.registry.select(f.a.id);await assert.rejects(p.run(approve(p)));
 p=prepareResourceUsageClient({...f,spawnImpl});f.change({owner:{}});await assert.rejects(p.run(approve(p)));
 p=prepareResourceUsageClient({...f,spawnImpl});const aborted=new AbortController();aborted.abort();await assert.rejects(p.run(approve(p),{signal:aborted.signal}));
 p=prepareResourceUsageClient({...f,spawnImpl});f.block();await assert.rejects(p.run(approve(p)));assert.equal(starts,0);
});
// Real stdio child fixture, strictly injected in test only; production spawn
// args are still checked and the fixed script never replaced on disk.
const fixture=`
 const mode=process.argv[1],tool=JSON.parse(process.argv[2]),value=JSON.parse(process.argv[3]);
 const rl=require('node:readline').createInterface({input:process.stdin});
 function out(s){process.stdout.write(s+'\\n');}
 function reply(id,result){out(JSON.stringify({jsonrpc:'2.0',id,result}));}
 rl.on('line',raw=>{
  const r=JSON.parse(raw);
  if(r.id===1){if(mode==='silent')return;reply(1,{protocolVersion:mode==='version'?'bad':'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'liminal-organization-resource-usage',version:'0.1.0'}});}
  if(r.id===2){if(mode==='foreign-tool')tool.name='organization_census';reply(2,{tools:mode==='extra-tool'?[tool,{name:'secret'}]:[tool]});}
  if(r.id===3){
   if(r.params.name!=='organization_resource_usage'||Object.keys(r.params.arguments).length)process.exit(44);
   if(mode==='oversize'){out('x'.repeat(33000));return;}
   if(mode==='utf8'){process.stdout.write(Buffer.from([255,10]));return;}
   if(mode==='duplicate'){out('{"jsonrpc":"2.0","id":3,"id":3,"result":{}}');return;}
   if(mode==='late-abort'){setTimeout(()=>reply(3,{content:[{type:'text',text:JSON.stringify(value)}]}),300);return;}
   if(mode==='bad-partition')value.inspectedSteps=6;
   if(mode==='bad-money')value.apiCost=0;
   if(mode==='private')value.provider='unwanted private text';
   if(mode==='zero-step-tokens')value.reported.steps=0,value.inspectedSteps--;
   if(mode==='history')value.olderHistoryOmitted=true;
   let text=JSON.stringify(value);
   if(mode==='rounded')text=text.replace('"tokensIn":23','"tokensIn":23.00000000000000001');
   if(mode==='inner-dupe')text=text.replace('"tokensIn":23','"tokensIn":23,"tokensIn":23');
   reply(3,{content:[{type:'text',text}]});
   if(mode==='trailing')out('{"private":"foreign"}');
   if(mode==='unfinished')process.stdout.write('x');
   if(mode==='exit-fail')process.exitCode=2;
   if(mode==='late-close')setTimeout(()=>{},1000);
  }
 });`;
function mock(mode,onSpawn=()=>{}){
 return (exe,args,options)=>{
  assert.equal(exe,process.execPath);assert.equal(args[1],'--organization-resource-usage');assert.equal(options.shell,false);
  const c=spawn(exe,['-e',fixture,mode,JSON.stringify(TOOL),JSON.stringify(expected)],options);
  onSpawn(c);return c;
 };
}
test('real stdio malformed handshake/tool, invalid framing, private/invalid counts, trailing output and nonzero exit refuse',async()=>{
 const f=setup();
 for(const mode of ['version','foreign-tool','extra-tool','oversize','utf8','duplicate','bad-partition','bad-money','private','zero-step-tokens','history','rounded','inner-dupe','trailing','unfinished','exit-fail']){
  let closed=false;const p=prepareResourceUsageClient({...f,spawnImpl:mock(mode,c=>c.once('close',()=>{closed=true;}))});
  await assert.rejects(p.run(approve(p)),/unavailable or stopped/,mode);assert(closed,mode);
 }
});
test('native deadline, explicit abort and authority revocation wait for actual child close; late response cannot escape',async()=>{
 const f=setup();let closed=false;
 let p=prepareResourceUsageClient({...f,spawnImpl:mock('silent',c=>c.once('close',()=>{closed=true;}))});
 const start=process.hrtime.bigint();await assert.rejects(p.run(approve(p)));assert(closed);assert(process.hrtime.bigint()-start>=3400000000n);
 const abort=new AbortController();closed=false;
 p=prepareResourceUsageClient({...f,spawnImpl:mock('late-abort',c=>{c.once('close',()=>{closed=true;});setTimeout(()=>abort.abort(),100);})});
 await assert.rejects(p.run(approve(p),{signal:abort.signal}));assert(closed);
 closed=false;p=prepareResourceUsageClient({...f,spawnImpl:mock('late-close',c=>{c.once('close',()=>{closed=true;});setTimeout(()=>f.change({instance:{}}),250);})});
 await assert.rejects(p.run(approve(p)));assert(closed);
});
test('independent blocking scope on pre-spawn deadline cannot spawn late',async()=>{
 const f=setup();let calls=0,starts=0;
 const scope=()=>{if(++calls===4){const began=process.hrtime.bigint();while(process.hrtime.bigint()-began<3650000000n){}}return f.scope();};
 const p=prepareResourceUsageClient({...f,scope,spawnImpl:(exe,args,opts)=>{starts++;return spawn(exe,['-e','process.exit(0)'],opts);}});
 await assert.rejects(p.run(approve(p)));assert.equal(starts,0);
});
test('independent scope callback abort at pre-spawn no child start',async()=>{
 const f=setup(),abort=new AbortController();let calls=0,starts=0;
 const scope=()=>{if(++calls===4)abort.abort();return f.scope();};
 const p=prepareResourceUsageClient({...f,scope,spawnImpl:(exe,args,opts)=>{starts++;return spawn(exe,['-e','process.exit(0)'],opts);}});
 await assert.rejects(p.run(approve(p),{signal:abort.signal}));assert.equal(starts,0);
});
test('independent actual child close scope callback blocking deadline must not release result',async()=>{
 const f=setup();let close=false;
 const scope=()=>{if(close){const began=process.hrtime.bigint();while(process.hrtime.bigint()-began<3650000000n){}}return f.scope();};
 const p=prepareResourceUsageClient({...f,scope,spawnImpl:(exe,args,opts)=>{const c=spawn(exe,args,opts);c.once('close',()=>close=true);return c;}});
 await assert.rejects(p.run(approve(p)));
});
test('independent actual child ignoring SIGTERM does not release before forced close',async()=>{
 const f=setup(),abort=new AbortController();let closed=false,settled=false,abortAt;
 const code=`process.on('SIGTERM',()=>{});process.stdin.resume();process.stdin.once('data',()=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:1,result:{protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'liminal-organization-resource-usage',version:'0.1.0'}}})+'\\n'));setInterval(()=>{},1000);`;
 const p=prepareResourceUsageClient({...f,spawnImpl:(exe,args,opts)=>{const c=spawn(exe,['-e',code],opts);c.once('close',()=>closed=true);c.stdout.once('data',()=>{abortAt=process.hrtime.bigint();abort.abort();});return c;}});
 const run=p.run(approve(p),{signal:abort.signal});run.then(()=>settled=true,()=>settled=true);
 while(!abortAt)await new Promise(r=>setTimeout(r,5));await new Promise(r=>setTimeout(r,100));assert.equal(settled,false);assert.equal(closed,false);
 await assert.rejects(run);assert(closed);assert(process.hrtime.bigint()-abortAt>=240000000n);
});
test('trusted permission callback abort on first run validation cannot spawn',async()=>{
 const f=setup(),abort=new AbortController();let calls=0,starts=0;
 const canProceed=()=>{if(++calls===3)abort.abort();return true;};
 const p=prepareResourceUsageClient({...f,canProceed,spawnImpl:(exe,args,opts)=>{starts++;return spawn(exe,args,opts);}});
 await assert.rejects(p.run(approve(p),{signal:abort.signal}));assert.equal(starts,0);
});
test('scope callback abort on actual tool-list response stops any tool/call egress',async()=>{
 const f=setup(),abort=new AbortController();let listed=false,closed=false;
 const sent=[];
 const scope=()=>{if(listed)abort.abort();return f.scope();};
 const p=prepareResourceUsageClient({...f,scope,spawnImpl:(exe,args,opts)=>{
  const child=spawn(exe,args,opts);
  const write=child.stdin.write.bind(child.stdin);
  child.stdin.write=(raw,...rest)=>{sent.push(JSON.parse(raw).method);return write(raw,...rest);};
  child.stdout.on('data',chunk=>{if(chunk.includes(Buffer.from('"id":2')))listed=true;});
  child.once('close',()=>{closed=true;});return child;
 }});
 await assert.rejects(p.run(approve(p),{signal:abort.signal}));
 assert(listed);assert(closed);assert.deepEqual(sent,['initialize','notifications/initialized','tools/list']);
});
test('independent permission callback changes owner during pre-spawn scope sample, no child authority',async()=>{
 const f=setup();let calls=0,starts=0;
 const canProceed=()=>{if(++calls===4)f.change({owner:{}});return true;};
 const p=prepareResourceUsageClient({...f,canProceed,spawnImpl:(exe,args,opts)=>{starts++;return spawn(exe,['-e','process.exit(0)'],opts);}});
 await assert.rejects(p.run(approve(p)));assert.equal(starts,0);
});
test('independent permission callback changes owner during actual child close, no stale result',async()=>{
 const f=setup();let close=false;
 const canProceed=()=>{if(close)f.change({owner:{}});return true;};
 const p=prepareResourceUsageClient({...f,canProceed,spawnImpl:(exe,args,opts)=>{const c=spawn(exe,args,opts);c.once('close',()=>close=true);return c;}});
 await assert.rejects(p.run(approve(p)));
});
