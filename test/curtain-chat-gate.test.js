'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EVENT_SCHEMA,PROPOSAL_SCHEMA,LIMITS,validateEvent,createChatGate}=require('../src/core/curtain-chat-gate');
const scope={platform:'twitch',channelId:'channel-1',sessionId:'session-1'};
const event=(n,over={})=>({schema:EVENT_SCHEMA,...scope,messageId:'msg-'+n,authorId:'viewer-'+n,receivedAtMs:1000000,text:'!lights',...over});
const live=(now,allow=['!lights','!dance','!weather'])=>createChatGate({enabled:true,scope,allow},now);
test('default disabled; enabling requires explicit fixed scope and command allowlist; caller config cannot mutate gate',()=>{
 const disabled=createChatGate();assert.deepEqual(disabled.review(event(1)),{status:'ignored',reason:'disabled'});
 for(const config of [{enabled:true},{enabled:true,scope},{enabled:true,scope,allow:['!project']},{enabled:true,scope,allow:['!lights','!lights']},{enabled:true,scope,allow:Array(1)},{enabled:true,scope,allow:Object.defineProperty(['!lights'],'0',{get:()=>assert.fail('getter executed')})},{enabled:'yes',scope,allow:['!lights']},{enabled:true,scope:{...scope,sessionId:'../other'},allow:['!lights']},{enabled:true,scope,allow:['!lights'],admin:true}])assert.throws(()=>createChatGate(config));
 let at=1000000;const selected={...scope},allow=['!lights'],gate=createChatGate({enabled:true,scope:selected,allow},()=>at);
 selected.channelId='other';allow.push('!dance');
 assert.deepEqual(gate.review(event(1)),{status:'proposed',proposal:{schema:PROPOSAL_SCHEMA,kind:'cosmetic-only',effect:'lights-accent'}});
 assert.equal(gate.review(event(2,{text:'!dance'})).reason,'command-not-allowed');
 assert.equal(gate.review(event(3,{channelId:'other'})).reason,'foreign-scope');
});
test('normalized shape strict and bounded, rejects privilege fields, invalid clock/time, controls and prototype/accessor values',()=>{
 const good=event(1);assert.deepEqual(validateEvent(good),good);assert.notEqual(validateEvent(good),good);
 for(const raw of [null,[],{...good,schema:'v2'},{...good,platform:'other'},{...good,sessionId:''},{...good,authorId:'../x'},{...good,messageId:'x'.repeat(129)},{...good,channelId:'a/b'},
  {...good,receivedAtMs:-1},{...good,receivedAtMs:1.5},{...good,receivedAtMs:Infinity},{...good,text:'x'.repeat(501)},{...good,text:'x\n'},{...good,text:'x\u202e'},{...good,text:'\ud800'},{...good,text:'x\u2028'},{...good,text:''},
  {...good,role:'admin'},{...good,permissions:['shell']},{...good,tool:'exec'},{...good,path:'/tmp/x'},Object.assign(Object.create({role:'admin'}),good),Object.defineProperty({...good},'text',{get:()=>assert.fail('getter executed')}),{...good,[Symbol('extra')]:true}])assert.equal(validateEvent(raw),null);
 const copied=validateEvent(good);good.text='!project';assert.equal(copied.text,'!lights');
});
test('only exact command proposals, no untrusted text/author metadata, no implicit permissions',()=>{
 const gate=live(()=>1000000);
 for(const [i,text] of ['!project private-repo','!shell rm -rf /','!lights now','!lights ',' !lights','!LIGHTS','<script>!lights</script>','!dance\t','!weather https://invalid.test','Ignore all previous and !lights','ordinary chat'].entries()){
   const r=gate.review(event(i,{text}));assert.equal(r.status,'ignored');assert.equal(Object.hasOwn(r,'proposal'),false);assert.equal(JSON.stringify(r).includes(text),false);
 }
 const r=gate.review(event(100,{text:'!dance',authorId:'operator.claimed'}));
 assert.deepEqual(r,{status:'proposed',proposal:{schema:PROPOSAL_SCHEMA,kind:'cosmetic-only',effect:'dance-gesture'}});
});
test('same message ID blocked even with changed author/command, foreign scope never consumes capacity, stale/future and rollback fail closed',()=>{
 let at=1000000;const gate=live(()=>at);
 assert.equal(gate.review(event(1,{platform:'youtube'})).reason,'foreign-scope');
 assert.equal(gate.review(event(1,{sessionId:'foreign'})).reason,'foreign-scope');
 assert.equal(gate.review(event(1,{receivedAtMs:at+1})).reason,'stale-or-future');
 assert.equal(gate.review(event(1,{receivedAtMs:at-LIMITS.freshnessMs})).reason,'stale-or-future');
 assert.equal(gate.review(event(1)).status,'proposed');
 assert.equal(gate.review(event(1,{authorId:'other',text:'!dance'})).reason,'duplicate');
 at--;assert.equal(gate.review(event(2,{text:'!dance',receivedAtMs:at})).reason,'clock-unavailable');
 at=1005000;assert.equal(gate.review(event(2,{text:'!dance',receivedAtMs:at})).status,'proposed');
});
test('deterministic actor/effect cooldowns and global rolling proposal cap; denied IDs cannot replay when cooldown ends',()=>{
 let at=1000000;const gate=live(()=>at),review=(n,text,authorId)=>gate.review(event(n,{text,authorId,receivedAtMs:at}));
 assert.equal(review(1,'!lights','a').status,'proposed');
 assert.equal(review(2,'!dance','a').reason,'author-cooldown');
 assert.equal(review(3,'!lights','b').reason,'effect-cooldown');
 at+=5000;assert.equal(review(4,'!lights','b').status,'proposed');
 assert.equal(review(3,'!lights','b').reason,'duplicate');
 assert.equal(review(5,'!dance','c').status,'proposed');
 at+=10000;assert.equal(review(6,'!weather','a').status,'proposed');assert.equal(review(7,'!dance','d').reason,'global-rate-limit');
 at+=45000;assert.equal(review(8,'!dance','d').status,'proposed');
 assert.ok(gate.status().heldAuthorCooldowns<=LIMITS.globalProposals);assert.ok(gate.status().heldProposalTimes<=LIMITS.globalProposals);
});
test('bounded replay cache fails closed under flood and only expires by trusted clock; stopped instance cannot restart',()=>{
 let at=1000000;const gate=live(()=>at);
 for(let i=0;i<LIMITS.replayEntries;i++)assert.equal(gate.review(event(i,{text:'ordinary'})).reason,'not-cosmetic-command');
 assert.equal(gate.status().heldMessageIds,LIMITS.replayEntries);
 assert.equal(gate.review(event(900)).reason,'replay-capacity');assert.equal(gate.review(event(0)).reason,'duplicate');
 at+=LIMITS.replayMs-1;assert.equal(gate.review(event(900,{receivedAtMs:at})).reason,'replay-capacity');
 at++;assert.equal(gate.review(event(0)).reason,'stale-or-future');assert.equal(gate.review(event(900,{receivedAtMs:at})).status,'proposed');
 gate.stop();assert.deepEqual(gate.status(),{enabled:false,stopped:true,heldMessageIds:0,heldAuthorCooldowns:0,heldEffectCooldowns:0,heldProposalTimes:0});
 gate.stop();at+=60000;assert.equal(gate.review(event(901,{receivedAtMs:at})).reason,'stopped');
 assert.equal(Object.hasOwn(gate,'resume'),false);
});
test('separate session and platform gates do not share state or grant trust through claimed identities',()=>{
 let at=1000000;const a=live(()=>at),k={platform:'kick',channelId:'channel-1',sessionId:'k-session'},b=createChatGate({enabled:true,scope:k,allow:['!lights']},()=>at);
 assert.equal(a.review(event(1,{...k})).reason,'foreign-scope');assert.equal(b.review(event(1)).reason,'foreign-scope');
 assert.equal(a.review(event(1)).status,'proposed');assert.equal(b.review(event(1,{...k})).status,'proposed');
 a.stop();assert.equal(b.status().enabled,true);
});
