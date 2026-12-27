'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {mapPersistedAdvisoryProfile,CANONICAL}=require('../src/harness/advisory-profile');
const providers=require('../src/harness/providers');
const entries=[
 ['https://api.openai.com/v1','gpt-6.2-sol','OPENAI_COUNCIL_API_KEY','openai-advisory'],
 ['https://api.anthropic.com/v1','claude-opus-5-6','ANTHROPIC_API_KEY','anthropic-advisory'],
 ['https://generativelanguage.googleapis.com/v1beta/openai','gemini-helium','GEMINI_API_KEY','gemini-advisory'],
];
const cfg=([endpoint,model,keyEnv])=>({kind:'openai-compatible',model,endpoint,keyEnv,remote:true});
test('only three official slashless persisted endpoints map to corresponding direct adapters',()=>{
 assert(Object.isFrozen(CANONICAL));assert.equal(Object.keys(CANONICAL).length,3);
 for(const entry of entries){
  const p=cfg(entry),before=JSON.stringify(p);
  const persisted=providers.validate({...p,endpoint:p.endpoint+'/'});
  assert.deepEqual(persisted,p); // real existing storage canonicalization
  const selected=mapPersistedAdvisoryProfile(Object.freeze(persisted));
  assert.deepEqual(selected,{kind:entry[3],model:entry[1],keyEnv:entry[2]});assert(Object.isFrozen(selected));
  assert.equal(JSON.stringify(p),before);assert.equal(JSON.stringify(persisted),before);
  assert(!Object.hasOwn(selected,'endpoint')&&!Object.hasOwn(selected,'remote')&&!Object.hasOwn(selected,'approved'));
 }
});
test('raw aliases, whitespace, noncanonical URL forms, full endpoint and other services never map',()=>{
 for(const entry of entries){
  const p=cfg(entry);
  for(const endpoint of [p.endpoint+'/',p.endpoint+' ', ' '+p.endpoint,p.endpoint+'\n',p.endpoint+'/chat/completions',p.endpoint+'?x=1',p.endpoint+'#fragment',p.endpoint.replace('https://','http://'),p.endpoint.replace('https://','https://x@'),p.endpoint.replace('https://','https://')+'.',p.endpoint.replace('https://','https://').replace('/v1',':443/v1'),p.endpoint.replace('https://','HTTPS://'),p.endpoint.replace('/v1','/%761')])assert.equal(mapPersistedAdvisoryProfile({...p,endpoint}),null,endpoint);
 }
 for(const endpoint of ['https://openrouter.ai/api/v1','http://127.0.0.1:11434','https://proxy.example/v1','https://aiplatform.googleapis.com/v1','https://generativelanguage.googleapis.com/v1beta','https://api.anthropic.com','https://api.anthropic.com/v1/messages','https://api.openai.com.evil.test/v1'])assert.equal(mapPersistedAdvisoryProfile({...cfg(entries[0]),endpoint}),null);
});
test('provider family, exact named key and model validation, ambiguous aliases and remote consent shape',()=>{
 for(const entry of entries){
  const p=cfg(entry);
  for(const changes of [{remote:false},{remote:1},{remote:'true'},{kind:'worker'},{kind:entry[3]},{keyEnv:null},{keyEnv:''},{keyEnv:'HOME'},{keyEnv:'PATH'},{keyEnv:'AWS_SECRET_ACCESS_KEY'},{keyEnv:p.keyEnv+'\n'},{keyEnv:' '+p.keyEnv},{keyEnv:p.keyEnv.toLowerCase()},{model:p.model+'\n'},{model:p.model+' latest'},{model:p.model+'-latest'},{model:p.model+'-default'},{model:'latest'},{model:'sonnet'},{model:'x/y'},{model:'http://other.example'},{model:'sk-proj-synthetic_1234567890'}, {model:{toString(){assert.fail('model coercion');}}}])assert.equal(mapPersistedAdvisoryProfile({...p,...changes}),null,JSON.stringify(changes));
 }
 const openai=cfg(entries[0]),claude=cfg(entries[1]),gemini=cfg(entries[2]);
 assert.equal(mapPersistedAdvisoryProfile({...openai,keyEnv:'ANTHROPIC_API_KEY'}),null);
 assert.equal(mapPersistedAdvisoryProfile({...claude,keyEnv:'OPENAI_API_KEY'}),null);
 assert.equal(mapPersistedAdvisoryProfile({...gemini,keyEnv:'OPENAI_API_KEY'}),null);
 assert.equal(mapPersistedAdvisoryProfile({...gemini,model:'claude-opus-5-6'}),null);
 assert.equal(mapPersistedAdvisoryProfile({...openai,model:'gemini-helium'}),null);
 assert.equal(mapPersistedAdvisoryProfile({...claude,model:'gpt-6.2-sol'}),null);
 for(const keyEnv of ['GOOGLE_API_KEY','GEMINI_COUNCIL_API_KEY'])assert.equal(mapPersistedAdvisoryProfile({...gemini,keyEnv}).keyEnv,keyEnv);
});
test('exact own enumerable data shape rejects accessors, proxies, inherited/hidden/extra fields without invoking them',()=>{
 const p=cfg(entries[0]);let touched=0;
 for(const k of Object.keys(p)){
  const copy={...p};Object.defineProperty(copy,k,{enumerable:true,get(){touched++;return p[k];}});
  assert.equal(mapPersistedAdvisoryProfile(copy),null);
  const hidden={...p};Object.defineProperty(hidden,k,{enumerable:false,value:p[k]});assert.equal(mapPersistedAdvisoryProfile(hidden),null);
 }
 const proxy=new Proxy(p,{get(){touched++;throw Error();},ownKeys(){touched++;throw Error();},getPrototypeOf(){touched++;throw Error();}});
 assert.equal(mapPersistedAdvisoryProfile(proxy),null);assert.equal(touched,0);
 for(const x of [{...p,secret:'not accepted'},{...p,[Symbol('extra')]:true},Object.create(p),Object.assign(Object.create({inherited:true}),p),null,[],42,()=>{},Object.assign({},p,{approved:true})])assert.equal(mapPersistedAdvisoryProfile(x),null);
 const missing={...p};delete missing.remote;assert.equal(mapPersistedAdvisoryProfile(missing),null);
 assert.equal(mapPersistedAdvisoryProfile(Object.assign(Object.create(null),p)).kind,'openai-advisory');
});
test('merely selecting profiles never reads environment or fetches; no config rewrite or implicit approval',()=>{
 const env=process.env,fetch=globalThis.fetch;let accesses=0;
 try{
  process.env=new Proxy({}, {get(){accesses++;throw Error('unexpected env read');},ownKeys(){accesses++;throw Error('unexpected env browse');}});
  globalThis.fetch=()=>{accesses++;throw Error('unexpected fetch');};
  for(const entry of entries)assert.equal(mapPersistedAdvisoryProfile(cfg(entry)).kind,entry[3]);
  assert.equal(accesses,0);
 }finally{process.env=env;globalThis.fetch=fetch;}
});
