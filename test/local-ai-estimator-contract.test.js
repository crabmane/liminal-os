'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {FORMAT,evaluate}=require('../src/core/local-ai-estimator-contract');
const {recommend}=require('../src/core/local-ai-setup');
const ROOT=path.resolve(__dirname,'..');
const G=1024**3, MAX=Number.MAX_SAFE_INTEGER;
const settings={task:'coding',preference:'balanced',gaming:false};
const model=(name,sizeBytes)=>({name,sizeBytes});
const rows=[model('large:8b',6*G),model('small:3b',2*G)];
const envelope=(machine={totalMB:32768,freeMB:24576},models=rows,s=settings)=>({format:FORMAT,machine,models,settings:s});
const valid=[
  envelope(),envelope({totalMB:4096,freeMB:2500}),envelope({totalMB:32768,freeMB:18000},rows,{...settings,gaming:true}),
  envelope({totalMB:16384,freeMB:10240}),envelope({totalMB:null,freeMB:null}),envelope({totalMB:100,freeMB:101}),
  envelope({totalMB:32768,freeMB:0}),envelope(undefined,[model('unknown:1b',null)]),envelope(undefined,[]),
  envelope(undefined,[...rows].reverse()),envelope(undefined,rows,{...settings,task:'agents'}),
  envelope(undefined,[model('b:1',1),model('A:1',1),model('z:1',null)]),
  envelope({totalMB:MAX,freeMB:MAX},[model('large:1',MAX)],{...settings,gaming:true}),
  envelope({totalMB:1,freeMB:0},[model('m:1',1)]),envelope(undefined,[model('m:1',1048577)])
];
for (const p of ['responsive','balanced','quality'])for(const task of ['conversation','coding','summary','agents'])valid.push(envelope(undefined,rows,{task,preference:p,gaming:true}));
for(let i=1;i<=32;i++)valid.push(envelope({totalMB:1000+i*997,freeMB:i*500},[model('size:1',i*G+1)],settings));
const bad=[
  null,[],{}, {...envelope(),format:'liminal-local-ai-estimator/2'}, {...envelope(),credential:'PRIVATE'},
  envelope({totalMB:MAX+1,freeMB:0}),envelope({totalMB:1.5,freeMB:0}),envelope({totalMB:true,freeMB:0}),
  envelope({totalMB:32768,freeMB:-1}),envelope({totalMB:32768,freeMB:0,vramMB:8192}),
  envelope(undefined,[model('m:1',MAX+1)]),envelope(undefined,[model('m:1',-1)]),envelope(undefined,[model('m:1',true)]),
  envelope(undefined,[model('m:1',1.2)]),envelope(undefined,[model('remote:latest',G)]),
  envelope(undefined,[model('name:cloud',G)]),envelope(undefined,[model('bad/name:1',G)]),
  envelope(undefined,[model('model:1\n',G)]),envelope(undefined,[model('a'.repeat(72)+':1',G)]),
  envelope(undefined,[model('m:1',G),model('M:1',G)]),envelope(undefined,[{name:'m:1',sizeBytes:G,digest:'PRIVATE'}]),
  envelope(undefined,[{name:'m:1'}]),envelope(undefined,[null]),envelope(undefined,Array.from({length:129},(_,i)=>model('m:'+i,G))),
  envelope(undefined,rows,{...settings,task:'other'}),envelope(undefined,rows,{...settings,gaming:1}),
  envelope(undefined,rows,{...settings,endpoint:'PRIVATE'})
];
test('versioned advisory contract uses actual Electron estimator and refuses unknown schema/unsafe input',()=>{
  for(const v of valid)assert.deepEqual(evaluate(v),{format:FORMAT,...recommend(v.machine,v.models,v.settings)});
  for(const v of bad)assert.deepEqual(evaluate(v),{error:'Invalid local AI estimator input.'});
  const first=evaluate(valid[0]);assert.equal(first.recommended,'small:3b');assert.equal(first.alternative,'large:8b');
  assert.equal(evaluate(valid[4]).recommended,null);assert.equal(evaluate(valid[6]).candidates[0].fit,'over-budget');
  assert.equal(evaluate(valid[10]).recommended,null);assert.equal(evaluate(valid[11]).recommended,'A:1');
  assert.equal(evaluate(valid[12]).candidates[0].memory.weightsMB,8589934592);
  let traps=0;const input=new Proxy(envelope(),{get(){traps++;throw Error('trap');}});
  assert.equal(evaluate(input).error,'Invalid local AI estimator input.');assert.equal(traps,0);
  const accessor=envelope();Object.defineProperty(accessor.machine,'totalMB',{get(){traps++;throw Error('trap');}});
  assert.ok(evaluate(accessor).error);assert.equal(traps,0);
});
test('real Godot 2D and 3D execute the same typed vector contract',{skip:!process.env.LIMINAL_LOCAL_AI_GODOT},()=>{
  const two=path.join(ROOT,'editions/godot'),three=path.join(ROOT,'editions/godot-3d');
  assert.deepEqual(fs.readFileSync(path.join(two,'src/local_ai_estimator.gd')),fs.readFileSync(path.join(three,'local_ai_estimator.gd')));
  assert.deepEqual(fs.readFileSync(path.join(two,'src/local_ai_review_math.gd')),fs.readFileSync(path.join(three,'local_ai_review_math.gd')));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-estimator-'));
  try{
    const cases=[...valid,...bad],file=path.join(dir,'vectors.json');
    fs.writeFileSync(file,JSON.stringify(cases));
    for(const [project,script] of [[two,'res://tests/local_ai_estimator_smoke.gd'],[three,'res://smoke_local_ai_estimator.gd']]){
      const run=spawnSync(process.env.LIMINAL_LOCAL_AI_GODOT,['--headless','--path',project,'--script',script,'--',file],{encoding:'utf8',timeout:30000,env:{...process.env,XDG_DATA_HOME:dir,XDG_CONFIG_HOME:dir,XDG_CACHE_HOME:dir}});
      assert.equal(run.status,0,run.stdout+run.stderr);assert.doesNotMatch(run.stdout+run.stderr,/SCRIPT ERROR|Parse Error/);
      const line=run.stdout.split('\n').find(x=>x.startsWith('LOCAL_AI_ESTIMATOR_RESULT:'));assert.ok(line,run.stdout+run.stderr);
      const actual=JSON.parse(line.slice('LOCAL_AI_ESTIMATOR_RESULT:'.length));
      assert.deepEqual(actual,cases.map(evaluate));
    }
    assert.deepEqual(fs.readFileSync(file),Buffer.from(JSON.stringify(cases)));
    console.log('Cross-edition estimator vectors:',cases.length);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
