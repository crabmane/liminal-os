'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {setupCatalog}=require('../src/core/ollama');
const {FORMAT,inspect}=require('../src/core/local-ai-catalog-contract');
const ROOT=path.resolve(__dirname,'..'),G=1024**3,A='a'.repeat(64),B='B'.repeat(64),MAX=Number.MAX_SAFE_INTEGER;
const record=(name='small:3b',size=G,extra={})=>({name,model:name,size,digest:A,details:{format:'gguf'},...extra});
const envelope=(models=[])=>({format:FORMAT,catalog:{models}});
const fail={error:'Invalid or ambiguous local AI catalog.'};
const valid=[
  envelope(),envelope([record(),record('large:8b',G*6,{digest:B})]),envelope([record('unknown:3b',null)]),
  envelope([null,false,123,'private-sentinel',[],{},record()]),envelope([record('cloud:3b'),record('name:remote'),record('bad/path:3b'),record('good:1')]),
  envelope([record('good:1',G,{details:{format:'gguf',family:'private-family'},remote_host:false,private:'secret'})]),
  envelope([record('bad:1',G,{model:'alias:1'}),record('bad:2',G,{digest:'x'.repeat(64)}),record('bad:3',G,{details:{format:'other'}})]),
  envelope([record('a'.repeat(71)+':'+ 'Z'.repeat(51),MAX),record('too-long:1\n'),record('a'.repeat(72)+':1')]),
  envelope([record('A:1',G,{digest:B}),record('b:1',1),record('c:1',MAX)]),
  envelope(Array.from({length:128},(_,i)=>record('m:'+i,G))),
  envelope(Array.from({length:1024},()=>null)),
  {...envelope([record()]),catalog:{models:[record()],untrusted:'secret'}}
];
for(const [i,size] of [0,-1,1.2,true,'1',[],{},null,MAX,MAX+1].entries())valid.push(envelope([record('size:'+i,size)]));
for(const [i,flag] of [null,false,0,'',true,1,-1,'local',[],{},[''],{host:'x'}].entries()){
  valid.push(envelope([record('host:'+i,G,{remote_host:flag}),record('model:'+i,G,{remote_model:flag})]));
}
for(const [i,detail] of [null,0,'gguf',[],{},true,{format:[]},{format:true},{format:'GGUF'},{format:'gguf'}].entries())valid.push(envelope([record('detail:'+i,G,{details:detail})]));
const bad=[
  null,[],{}, {...envelope(),format:'liminal-local-ai-catalog/2'}, {...envelope(),token:'secret'},
  {format:FORMAT,catalog:null},{format:FORMAT,catalog:{models:null}},{format:FORMAT,catalog:{models:{}}},
  envelope(Array.from({length:1025},()=>null)),envelope(Array.from({length:129},(_,i)=>record('a:'+i))),
  envelope([record(),record()]),envelope([record(),record('SMALL:3b',G,{remote_host:'private'})]),
  envelope([record(),record('else:3b',G,{model:'small:3b',details:null})]),
  envelope([record(),{model:'SMALL:3B'}]),envelope([record(),{name:'small:3b',model:'SMALL:3B'}])
];
test('typed catalog uses production Electron rules; bounded projection strips unknown metadata',()=>{
  for(const input of valid)assert.deepEqual(inspect(input),{format:FORMAT,models:setupCatalog(input.catalog)});
  for(const input of bad)assert.deepEqual(inspect(input),fail);
  assert.deepEqual(inspect(valid[1]).models,[{name:'small:3b',digest:A,sizeBytes:G},{name:'large:8b',digest:B,sizeBytes:6*G}]);
  assert.equal(inspect(valid[2]).models[0].sizeBytes,null);
  assert.equal(inspect(envelope([record('x:1',G,{remote_host:[]})])).models.length,0);
  assert.equal(inspect(envelope([record('x:1',G,{remote_model:{}})])).models.length,0);
  assert.doesNotMatch(JSON.stringify(valid.map(inspect)),/private-sentinel|private-family|secret/);
  let traps=0;const getter=()=>{traps++;throw Error('private');};
  const row=record();Object.defineProperty(row,'name',{get:getter});
  assert.deepEqual(inspect(envelope([row])),fail);
  const proxy=new Proxy(record(),{get:getter,ownKeys:getter,getPrototypeOf:getter});
  assert.deepEqual(inspect(envelope([proxy])),fail);
  const unknown=record();Object.defineProperty(unknown,'ignored',{get:getter});
  const detail={};Object.defineProperty(detail,'format',{get:getter});
  assert.deepEqual(inspect(envelope([record('detail:1',G,{details:detail})])),fail);
  assert.deepEqual(inspect(envelope([record('detail:1',G,{details:new Proxy({},{get:getter,ownKeys:getter,getPrototypeOf:getter})})])),fail);
  assert.deepEqual(inspect(envelope([unknown])),inspect(envelope([record()])));
  const arr=[record()];Object.defineProperty(arr,0,{get:getter});
  assert.deepEqual(inspect(envelope(arr)),fail);
  assert.deepEqual(inspect(envelope(new Array(1))),fail);
  assert.equal(traps,0);
});
test('real Godot editions evaluate identical catalog vectors without network',{skip:!process.env.LIMINAL_LOCAL_AI_GODOT},()=>{
  const two=path.join(ROOT,'editions/godot'),three=path.join(ROOT,'editions/godot-3d');
  assert.deepEqual(fs.readFileSync(path.join(two,'src/local_ai_catalog.gd')),fs.readFileSync(path.join(three,'local_ai_catalog.gd')));
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-catalog-'));
  try{
    const cases=[...valid,...bad],file=path.join(temp,'typed-cases.json'),source=JSON.stringify(cases);
    fs.writeFileSync(file,source);
    for(const [project,script] of [[two,'res://tests/local_ai_catalog_smoke.gd'],[three,'res://smoke_local_ai_catalog.gd']]){
      const run=spawnSync(process.env.LIMINAL_LOCAL_AI_GODOT,['--headless','--path',project,'--script',script,'--',file],{encoding:'utf8',timeout:30000,env:{...process.env,XDG_DATA_HOME:temp,XDG_CONFIG_HOME:temp,XDG_CACHE_HOME:temp}});
      assert.equal(run.status,0,run.stdout+run.stderr);
      assert.doesNotMatch(run.stdout+run.stderr,/SCRIPT ERROR|Parse Error/);
      const row=run.stdout.split('\n').find(x=>x.startsWith('LOCAL_AI_CATALOG_RESULT:'));
      assert.ok(row,run.stdout+run.stderr);
      assert.deepEqual(JSON.parse(row.slice('LOCAL_AI_CATALOG_RESULT:'.length)),cases.map(inspect));
    }
    assert.equal(fs.readFileSync(file,'utf8'),source);
    console.log('Cross-edition catalog vectors:',cases.length);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('Godot strict raw catalog reader refuses malformed bytes in each edition',{skip:!process.env.LIMINAL_LOCAL_AI_GODOT},()=>{
  const two=path.join(ROOT,'editions/godot'),three=path.join(ROOT,'editions/godot-3d');
  assert.deepEqual(fs.readFileSync(path.join(two,'src/local_ai_catalog_bytes.gd')),fs.readFileSync(path.join(three,'local_ai_catalog_bytes.gd')));
  assert.deepEqual(fs.readFileSync(path.join(two,'src/local_ai_inventory.gd')),fs.readFileSync(path.join(three,'local_ai_inventory.gd')));
  assert.deepEqual(fs.readFileSync(path.join(two,'src/local_ai_catalog_fit.gd')),fs.readFileSync(path.join(three,'local_ai_catalog_fit.gd')));
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-catalog-bytes-'));
  try{
    for(const [project,script] of [[two,'res://tests/local_ai_catalog_bytes_smoke.gd'],[three,'res://smoke_local_ai_catalog_bytes.gd']]){
      const run=spawnSync(process.env.LIMINAL_LOCAL_AI_GODOT,['--headless','--path',project,'--script',script],{encoding:'utf8',timeout:30000,env:{...process.env,XDG_DATA_HOME:temp,XDG_CONFIG_HOME:temp,XDG_CACHE_HOME:temp}});
      assert.equal(run.status,0,run.stdout+run.stderr);
      assert.doesNotMatch(run.stdout+run.stderr,/SCRIPT ERROR|Parse Error|Unicode parsing error/);
      assert.ok(run.stdout.split('\n').includes('LOCAL_AI_CATALOG_BYTES_OK'),run.stdout+run.stderr);
    }
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
