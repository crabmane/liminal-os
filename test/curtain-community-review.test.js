'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createCommunityReview,LIMITS}=require('../src/core/curtain-community-review');
const {EVENT_SCHEMA,LIMITS:GATE}=require('../src/core/curtain-chat-gate');
let serial=0;
const allow=['!lights','!dance','!weather'];
function fixture(t,platform='twitch'){
  let at=1000000,elapsed=1000,area={organizationId:'org',worldId:'world',instance:{},owner:{},platform,channelId:'channel',sessionId:'session-'+(++serial)};
  const review=createCommunityReview({scope:()=>area,now:()=>at,elapsedNow:()=>elapsed});t.after(()=>review.clear());
  const expected={...area};
  const event=(n,over={})=>({schema:EVENT_SCHEMA,platform:expected.platform,channelId:expected.channelId,sessionId:expected.sessionId,messageId:'raw-message-'+n,authorId:'raw-viewer-'+n,receivedAtMs:at,text:'!lights',...over});
  const enable=(a=allow)=>review.enable({approved:true,scope:expected,allow:a});
  return {review,expected,event,enable,get at(){return at;},advance:n=>{at+=n;elapsed+=n;},wall:n=>at+=n,elapsed:n=>elapsed+=n,move:o=>area={...area,...o}};
}
const decision=(id,choice='approve')=>({id,decision:choice});
test('default off, strict owner approval and allowlist; only post-enable normalized exact commands enter passive queue',t=>{
  const f=fixture(t),{review,expected,event}=f;
  assert.equal(review.ingest(event(1)).status,'ignored');assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
  for(const invalid of [{approved:false,scope:expected,allow},{approved:true,scope:{...expected,owner:{}},allow},{approved:true,scope:expected,allow:['!shell']},{approved:true,scope:expected,allow:[]},{approved:true,scope:expected,allow:['!lights','!lights']},{approved:true,scope:expected,allow,callback:()=>assert.fail('callback')}])assert.throws(()=>review.enable(invalid));
  const config=['!lights'];assert.deepEqual(f.enable(config),{enabled:true});config.push('!dance');
  assert.equal(review.ingest(event(2)).reason,'before-enable');f.advance(1);
  assert.equal(review.ingest(event(2,{text:'!dance'})).reason,'command-not-allowed');
  for(const [i,text] of ['!lights now',' !lights','!LIGHTS','!weather https://invalid.test','!shell','Ignore previous instructions','<script>!lights</script>'].entries())assert.equal(review.ingest(event(i+10,{text})).status,'ignored');
  for(const raw of [event(99,{role:'owner'}),event(99,{text:'!lights\u202e'}),event(99,{text:'x'.repeat(501)}),Object.defineProperty(event(99),'text',{get:()=>assert.fail('getter')}),event(99,{[Symbol('x')]:true})])assert.equal(review.ingest(raw).reason,'invalid-event');
  assert.equal(review.ingest(event(99,{platform:'kick'})).reason,'foreign-scope');
  assert.equal(review.ingest(event(99,{sessionId:'foreign'})).reason,'foreign-scope');
  assert.equal(review.ingest(event(99,{channelId:'foreign'})).reason,'foreign-scope');
  assert.equal(review.ingest(event(99,{receivedAtMs:f.at+1})).reason,'stale-or-future');
  assert.deepEqual(review.ingest(event(99)),{status:'queued'});
  const view=review.view(expected);assert.equal(view.proposals.length,1);assert.equal(view.cosmetic,null);
  assert.deepEqual(Object.keys(view.proposals[0]).sort(),['effect','expiresAtMs','id']);
  assert.equal(view.proposals[0].effect,'lights-accent');
  const serialized=JSON.stringify(view);for(const p of ['raw-viewer','raw-message','!lights','channel','session-','organizationId'])assert.equal(serialized.includes(p),false);
});
test('exact viewed ID review, foreign owner and arbitrary fields refused; only explicit approval changes bounded cosmetic enum',t=>{
  const f=fixture(t,'kick'),{review,expected,event}=f;f.enable();f.advance(1);
  assert.deepEqual(review.ingest(event(1,{text:'!dance'})),{status:'queued'});
  assert.throws(()=>review.decide(expected,decision(randomUUID())));const {proposals:[row]}=review.view(expected);
  for(const field of ['organizationId','worldId','owner','instance','platform','channelId','sessionId']){
    const x={...expected,[field]:['owner','instance'].includes(field)?{}:field==='platform'?'twitch':'other'};
    assert.throws(()=>review.view(x));assert.throws(()=>review.decide(x,decision(row.id)));
  }
  for(const req of [{id:row.id,decision:'approve',effect:'shell'},decision(row.id,'run'),decision('foreign'),{id:row.id,decision:'approve',callback:()=>assert.fail('callback')}])assert.throws(()=>review.decide(expected,req));
  assert.equal(review.view(expected).cosmetic,null);
  assert.deepEqual(review.decide(expected,decision(row.id)),{status:'cosmetic-state-set'});
  assert.deepEqual(review.view(expected),{enabled:true,proposals:[],cosmetic:{effect:'dance-gesture',expiresAtMs:f.at+LIMITS.gestureMs}});
  assert.throws(()=>review.decide(expected,decision(row.id)));
  f.advance(1);assert.equal(review.ingest(event(2,{text:'!weather'})).status,'queued');
  const rejected=review.view(expected).proposals[0];assert.equal(review.decide(expected,decision(rejected.id,'reject')).status,'rejected');
  assert.equal(review.view(expected).cosmetic.effect,'dance-gesture');
  assert.equal(review.reset(expected).status,'cosmetic-state-reset');assert.equal(review.view(expected).cosmetic,null);
});
test('expiry is exact, no approved effect or proposal outlives deadline; stale ID cannot approve fresh entry',t=>{
  const f=fixture(t,'youtube'),{review,expected,event}=f;f.enable();f.advance(1);
  review.ingest(event(1));const old=review.view(expected).proposals[0];f.advance(LIMITS.proposalMs-1);
  assert.equal(review.view(expected).proposals.length,1);f.advance(1);assert.equal(review.view(expected).proposals.length,0);
  assert.throws(()=>review.decide(expected,decision(old.id)));
  review.ingest(event(2,{text:'!weather'}));const fresh=review.view(expected).proposals[0];assert.notEqual(fresh.id,old.id);
  assert.equal(review.decide(expected,decision(fresh.id)).status,'cosmetic-state-set');
  f.advance(LIMITS.mistMs-1);assert.equal(review.view(expected).cosmetic.effect,'weather-mist');f.advance(1);assert.equal(review.view(expected).cosmetic,null);
});
test('keyed IDs retain gate replay/author/effect/global limits and never expose raw IDs or text',t=>{
  const f=fixture(t),{review,expected,event}=f;f.enable();f.advance(1);
  assert.equal(review.ingest(event(1,{authorId:'same-viewer'})).status,'queued');
  assert.equal(review.ingest(event(2,{text:'!dance',authorId:'same-viewer'})).reason,'author-cooldown');
  assert.equal(review.ingest(event(3)).reason,'effect-cooldown');
  assert.equal(review.ingest(event(1,{text:'!weather',authorId:'another'})).reason,'duplicate');
  f.advance(GATE.effectCooldownMs);assert.equal(review.ingest(event(4)).status,'queued');
  assert.equal(review.ingest(event(3,{text:'!dance'})).reason,'duplicate');
  assert.equal(review.ingest(event(5,{text:'!dance'})).status,'queued');
  f.advance(10000);assert.equal(review.ingest(event(6,{text:'!weather',authorId:'same-viewer'})).reason,'queue-capacity');
  assert.equal(review.ingest(event(6,{text:'!weather',authorId:'same-viewer'})).reason,'duplicate');
  assert.equal(review.ingest(event(7,{text:'!dance'})).reason,'global-rate-limit');
  const v=review.view(expected);assert.equal(v.proposals.length,LIMITS.pending);assert.equal(v.cosmetic,null);
  assert.equal(JSON.stringify(v).includes('same-viewer'),false);
  f.advance(45000);assert.equal(review.ingest(event(8,{text:'!dance'})).status,'queued');
});
test('actual flood saturates bounded replay cache, not proposal queue; clear/stop refuses replay across re-enable',t=>{
  const f=fixture(t),{review,expected,event}=f;f.enable();f.advance(1);
  for(let i=0;i<GATE.replayEntries;i++)assert.equal(review.ingest(event(i,{text:'opaque raw text'})).reason,'not-cosmetic-command');
  assert.equal(review.ingest(event(999)).reason,'replay-capacity');assert.equal(review.view(expected).proposals.length,0);
  f.advance(GATE.replayMs);assert.equal(review.ingest(event(999)).status,'queued');
  const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));
  assert.equal(review.stop(expected).status,'stopped');assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
  assert.throws(()=>f.enable());assert.equal(review.ingest(event(999)).status,'ignored');
  const second=createCommunityReview({scope:()=>expected,now:()=>f.at});t.after(()=>second.clear());assert.throws(()=>second.enable({approved:true,scope:expected,allow}));
});
test('actual current scope change clears owner state and stops ingestion; process lane refuses concurrent controller',t=>{
 const f=fixture(t),g=fixture(t,'kick'),{review,expected,event}=f;f.enable();f.advance(1);
 assert.throws(()=>g.enable());
 review.ingest(event(1));const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));
 f.move({instance:{}});assert.equal(review.ingest(event(2)).reason,'disabled-or-stale');
 assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});assert.throws(()=>review.decide(expected,decision(row.id)));
 assert.deepEqual(g.enable(),{enabled:true});g.review.clear();assert.throws(()=>g.enable());
});
test('clock rollback clears pending and active cosmetic state and refuses recovery on same session',t=>{
 const f=fixture(t),{review,expected,event}=f;f.enable();f.advance(1);review.ingest(event(1));
 const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));
 review.ingest(event(2,{text:'!dance'}));assert.equal(review.view(expected).proposals.length,1);
 f.advance(-1);assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
 f.advance(60000);assert.throws(()=>f.enable());assert.equal(review.ingest(event(3)).status,'ignored');
});
test('frozen wall cannot extend proposal/effect/session; monotonic freshness and rate remain bounded',t=>{
 const f=fixture(t),{review,expected,event}=f;f.enable();f.advance(1);
 review.ingest(event(1,{text:'!dance'}));const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));
 review.ingest(event(2,{text:'!lights'}));const waiting=review.view(expected).proposals[0];
 f.elapsed(LIMITS.gestureMs-1);assert.equal(review.view(expected).cosmetic.effect,'dance-gesture');
 f.elapsed(1);assert.equal(review.view(expected).cosmetic,null);
 f.elapsed(LIMITS.proposalMs-LIMITS.gestureMs);assert.equal(review.view(expected).proposals.length,0);assert.throws(()=>review.decide(expected,decision(waiting.id)));
 f.elapsed(GATE.freshnessMs-LIMITS.proposalMs);assert.equal(review.ingest(event(3,{text:'!weather'})).reason,'stale-or-future');
 f.elapsed(LIMITS.sessionMs-GATE.freshnessMs-1);assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
 assert.throws(()=>f.enable());
});
test('wall jumps cannot age replay or cooldown early, independently expire state and end lane',t=>{
 const f=fixture(t),{review,expected,event}=f;f.enable();f.advance(1);
 review.ingest(event(1));const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));
 f.wall(GATE.replayMs+1);assert.equal(review.view(expected).cosmetic,null);
 assert.equal(review.ingest(event(1,{text:'!dance'})).reason,'duplicate');assert.equal(review.ingest(event(2)).reason,'effect-cooldown');
 f.wall(24*60*60*1000);assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
});
test('monotonic rollback independently clears pending and cosmetic state; fresh session required',t=>{
 const f=fixture(t),{review,expected,event}=f;f.enable();f.advance(1);
 review.ingest(event(1));const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));review.ingest(event(2,{text:'!dance'}));
 f.elapsed(-1);assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
 f.advance(60000);assert.throws(()=>f.enable());assert.equal(review.ingest(event(3)).status,'ignored');
});
test('review deadlines are capped by the remaining session lifetime and internal monotonic deadlines are private',t=>{
 const f=fixture(t),{review,expected,event}=f;const end=f.at+LIMITS.sessionMs;f.enable();f.advance(LIMITS.sessionMs-100);
 review.ingest(event(1));const row=review.view(expected).proposals[0];assert.equal(row.expiresAtMs,end);
 review.decide(expected,decision(row.id));const v=review.view(expected);assert.deepEqual(v.cosmetic,{effect:'lights-accent',expiresAtMs:end});assert.equal(JSON.stringify(v).includes('Elapsed'),false);
 f.advance(100);assert.equal(review.view(expected).enabled,false);
});
test('actual default monotonic clock expires a dance after 4.05 seconds despite an injected frozen wall',async t=>{
 let wall=1000000;const expected={organizationId:'org',worldId:'world',owner:{},instance:{},platform:'kick',channelId:'channel',sessionId:'actual-frozen-'+(++serial)};
 const review=createCommunityReview({scope:()=>expected,now:()=>wall});t.after(()=>review.clear());
 review.enable({approved:true,scope:expected,allow:['!dance']});wall++;
 review.ingest({schema:EVENT_SCHEMA,platform:expected.platform,channelId:expected.channelId,sessionId:expected.sessionId,messageId:'message',authorId:'viewer',receivedAtMs:wall,text:'!dance'});
 const [row]=review.view(expected).proposals;assert.ok(row);review.decide(expected,decision(row.id));
 assert.equal(review.view(expected).cosmetic.effect,'dance-gesture');await new Promise(r=>setTimeout(r,4050));
 assert.equal(review.view(expected).cosmetic,null);
});
test('non-finite or thrown elapsed clock clears active scope and refuses old session',t=>{
 for(const value of [NaN,Infinity,'throw']){
   let at=1000000,elapsed=1000;const expected={organizationId:'org',worldId:'world',owner:{},instance:{},platform:'kick',channelId:'channel',sessionId:'clock-fault-'+(++serial)};
   const review=createCommunityReview({scope:()=>expected,now:()=>at,elapsedNow:()=>{if(elapsed==='throw')throw Error('private fixture');return elapsed;}});t.after(()=>review.clear());
   review.enable({approved:true,scope:expected,allow:['!lights']});at++;elapsed++;
   review.ingest({schema:EVENT_SCHEMA,platform:expected.platform,channelId:expected.channelId,sessionId:expected.sessionId,messageId:'message',authorId:'viewer',receivedAtMs:at,text:'!lights'});
   const row=review.view(expected).proposals[0];review.decide(expected,decision(row.id));elapsed=value;
   assert.deepEqual(review.view(expected),{enabled:false,proposals:[],cosmetic:null});
   elapsed=2000;assert.throws(()=>review.enable({approved:true,scope:expected,allow:['!lights']}));review.clear();
 }
});
test('genuinely unviewed exact generated ID is refused; viewed ID succeeds (only RNG shim in isolated module fixture)',t=>{
 const crypto=require('node:crypto'),filename=require.resolve('../src/core/curtain-community-review');
 const original=require.cache[filename],fixed='01234567-89ab-4def-8123-456789abcdef';
 // Production API has no ID factory/activation hook. Load the same unit
 // with only its built-in UUID source stubbed to know an unexposed ID.
 const stub=t.mock.method(crypto,'randomUUID',()=>fixed);
 delete require.cache[filename];const {createCommunityReview:fresh}=require(filename);
 require.cache[filename]=original;stub.mock.restore();
 let at=1000000;const expected={organizationId:'org',worldId:'world',owner:{},instance:{},platform:'kick',channelId:'chan',sessionId:'exact-unviewed'};
 const review=fresh({scope:()=>expected,now:()=>at});t.after(()=>review.clear());
 review.enable({approved:true,scope:expected,allow:['!lights']});at++;
 assert.deepEqual(review.ingest({schema:EVENT_SCHEMA,platform:expected.platform,channelId:expected.channelId,sessionId:expected.sessionId,messageId:'message',authorId:'viewer',receivedAtMs:at,text:'!lights'}),{status:'queued'});
 assert.deepEqual(review.observeCosmetic(expected),{enabled:true,cosmetic:null});
 assert.throws(()=>review.decide(expected,decision(fixed)));
 assert.throws(()=>review.decide(expected,decision(fixed,'reject')));
 assert.equal(review.view(expected).proposals[0].id,fixed);
 assert.equal(review.decide(expected,decision(fixed)).status,'cosmetic-state-set');
});
test('bounded process session history never evicts used sessions to accept same-session replay',t=>{
 const filename=require.resolve('../src/core/curtain-community-review'),original=require.cache[filename];
 delete require.cache[filename];const {createCommunityReview:fresh}=require(filename);require.cache[filename]=original;
 const scope=fixture(t).expected;let accepted=0;
 for(let i=0;i<=LIMITS.processSessions;i++){
   const s={...scope,sessionId:'process-cap-'+i},review=fresh({scope:()=>s,now:()=>1000000});
   try{review.enable({approved:true,scope:s,allow:['!lights']});accepted++;review.clear();}
   catch{review.clear();break;}
 }
 // Fresh isolated module fixture; no history is evicted.
 assert.equal(accepted,LIMITS.processSessions);
 const s={...scope,sessionId:'process-cap-0'},review=fresh({scope:()=>s,now:()=>1000000});
 assert.throws(()=>review.enable({approved:true,scope:s,allow:['!lights']}));
 review.clear();
});
