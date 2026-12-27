'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createBroadcastConsentGuard}=require('../src/desktop/broadcast-consent-guard');
const {createKickNativeConsent}=require('../src/desktop/kick-native-consent');
const {createBroadcastShutdown,LIMITS}=require('../src/desktop/broadcast-shutdown');
const selected={broadcasterId:'42',channelSlug:'fixture-channel',routeId:'relay-1'},localUrl='http://127.0.0.1:49152/kick/relay-1';
const scope=()=>({organizationId:'o',worldId:'w',owner:{},instance:{}});
const tick=()=>new Promise(r=>setImmediate(r));
test('actual native consent seam uses current owner, cancel defaults, JSON chooser, private exact loopback forwarding and cleanup attestation',async()=>{
 let s=scope(),blocked=false,release;const calls=[];
 const guard=createBroadcastConsentGuard({scope:()=>s,blocked:()=>blocked});
 const dialog={showMessageBox(owner,options){calls.push({owner,options});return new Promise(r=>release=r);},showOpenDialog(owner,options){calls.push({owner,options});return new Promise(r=>release=r);}};
 const consent=createKickNativeConsent({guard,dialog});
 const prep=consent.confirmPrepare(selected);assert.equal(calls[0].owner,s.owner);assert.equal(calls[0].options.defaultId,0);assert.equal(calls[0].options.cancelId,0);release({response:0});assert.equal(await prep,false);
 const choose=consent.selectConfig();assert.equal(calls[1].owner,s.owner);assert.deepEqual(calls[1].options.properties,['openFile']);assert.deepEqual(calls[1].options.filters[0].extensions,['json']);release({canceled:false,filePaths:['/fixture/private.json']});assert.equal(await choose,'/fixture/private.json');
 const invalid=await consent.confirmForwarding({...selected,localUrl:'https://outside.invalid/'});assert.deepEqual(invalid,{forwardingConfirmed:false,cleanupApproved:false});assert.equal(calls.length,2);
 const forward=consent.confirmForwarding({...selected,localUrl});assert.equal(calls[2].owner,s.owner);assert.equal(calls[2].options.defaultId,0);assert.equal(calls[2].options.cancelId,0);
 assert.ok(calls[2].options.detail.includes(localUrl));assert.match(calls[2].options.detail,/does not create a public endpoint/);assert.match(calls[2].options.detail,/exact same-token owned subscription cleanup/);
 await assert.rejects(guard.dialog('twitch',()=>assert.fail('parallel dialog')));release({response:1});assert.deepEqual(await forward,{forwardingConfirmed:true,cleanupApproved:true});
 const late=consent.confirmForwarding({...selected,localUrl});blocked=true;release({response:1});assert.deepEqual(await late,{forwardingConfirmed:false,cleanupApproved:false});
 blocked=false;const moved=consent.selectConfig();s={...s,owner:{}};release({canceled:false,filePaths:['/fixture/stale.json']});assert.equal(await moved,null);
});
test('normal quit clears then observes bounded async cleanup, no warning after verified closure, cancel-default warning on failure',async()=>{
 let s={active:false,pending:true,failed:false},time=0,clears=0,warnings=0,quits=0,prevented=0;
 const q=createBroadcastShutdown({clear:()=>clears++,observe:()=>s,warn:async()=>{warnings++;return true;},quit:()=>quits++,now:()=>time,sleep:async ms=>{time+=ms;if(time>=100)s={active:false,pending:false,failed:false};}});
 q.beforeQuit({preventDefault:()=>prevented++});await tick();assert.equal(prevented,1);assert.equal(clears,1);assert.equal(warnings,0);assert.equal(quits,1);
 q.beforeQuit({preventDefault:()=>assert.fail('approved quit reblocked')});
 let accept=false;s={active:false,pending:true,failed:true};time=0;warnings=quits=0;
 const blocked=createBroadcastShutdown({clear(){},observe:()=>s,warn:async()=>{warnings++;return accept;},quit:()=>quits++,now:()=>time,sleep:async ms=>{time+=ms;}});
 blocked.beforeQuit({preventDefault(){}});await tick();assert.equal(time,LIMITS.waitMs);assert.equal(warnings,1);assert.equal(quits,0);
 accept=true;blocked.beforeQuit({preventDefault(){}});await tick();assert.equal(warnings,2);assert.equal(quits,1);
});
test('normal owner window close is held for cleanup, duplicate quit does not rerun cleanup wait, confirmed quit permits close',async()=>{
 let s={active:true,pending:false,failed:false},release,waitingQuit=0,prevented=0,warnings=0;
 const q=createBroadcastShutdown({clear(){s={active:false,pending:true,failed:false};},observe:()=>s,warn:async()=>{warnings++;return false;},quit(){waitingQuit++;},sleep:()=>new Promise(r=>release=r)});
 q.windowClose({preventDefault(){prevented++;}});assert.equal(waitingQuit,1);assert.equal(prevented,1);
 q.beforeQuit({preventDefault(){prevented++;}});q.beforeQuit({preventDefault(){prevented++;}});
 assert.ok(release);s={active:false,pending:false,failed:false};release();await tick();
 assert.equal(warnings,0);assert.equal(waitingQuit,2);q.windowClose({preventDefault(){assert.fail('confirmed close held');}});
});
test('main bridge keeps host CPU and GPU sampling and all existing local/provider clears in the guarded world-scoped quit barrier',()=>{
 const main=fs.readFileSync(path.join(__dirname,'../src/desktop/main.js'),'utf8'),preload=fs.readFileSync(path.join(__dirname,'../src/desktop/preload.js'),'utf8');
 assert.match(main,/\.\.\.kick\.actions/);assert.match(main,/provider==='kick'\?broadcast\.exclusiveBlocked\(\)\|\|youtube\.exclusiveBlocked\(\)/);
 assert.match(main,/kick\.coexistenceBlocked\(\)\|\|/);assert.match(main,/createKickNativeConsent\(\{guard:broadcastGuard,dialog\}\)/);
 assert.match(main,/for\(const provider of \[obs,broadcast,youtube,kick\]\)try\{provider\.clear\(\);\}/);
 for(const event of ['closed','render-process-gone','did-start-navigation'])assert.ok(main.includes("'"+event+"',()=>{clearBroadcast();}"));
 assert.match(main,/win\.on\('close',event=>broadcastShutdown\.windowClose\(event\)\)/);assert.match(main,/app\.on\('before-quit',event=>broadcastShutdown\.beforeQuit\(event\)\)/);assert.match(main,/observe:\(\)=>observeBroadcastCleanup\(broadcast,youtube,kick,obs,resourceMcp,homeAssistant,workforcePrivate,hostGpu,ollamaVersion,lmStudioInventory,localOcr,localSpeech\)/);
 assert.match(main,/const clearBroadcast=\(\)=>\{let failed=false;try\{localSpeech\.clear\(\);\}catch\{failed=true;\}try\{localOcr\.clear\(\);\}catch\{failed=true;\}try\{scout\.clear\(\);\}catch\{failed=true;\}try\{layoutProfiles\.clear\(\);\}catch\{failed=true;\}try\{academySkillLibrary\.clear\(\);\}catch\{failed=true;\}try\{academyCase\.clear\(\);\}catch\{failed=true;\}try\{hostCpu\.clear\(\);\}catch\{failed=true;\}try\{hostGpu\.clear\(\);\}catch\{failed=true;\}try\{hostGraphics\.clear\(\);\}catch\{failed=true;\}try\{resourceMcp\.clear\(\);\}catch\{failed=true;\}/);
 assert.match(main,/const academySkillLibrary=require\('\.\.\/core\/academy-skill-library'\)\.createAcademySkillLibrary\(\{current:\(\)=>\{\s*const s=broadcastScope\(\),eco=s&&modules\.get\(s\.worldId\)\?\.eco;return s&&eco&&organizations\.selectedId===ACTIVE_ORGANIZATION&&broadcastShutdown\.canBegin\(\)\?\{\.\.\.s,eco\}:null;\s*\}\}\);/);
 assert.match(main,/'ecosystem\.academySkillPage':academySkillLibrary\.list,\s*'ecosystem\.academySkillInspect':academySkillLibrary\.inspect/);
 assert.match(main,/confirm:createResourceMcpNativeConsent\(\{guard:broadcastGuard,dialog\}\)/);
 assert.match(main,/try\{dockerInventory\.clear\(\);\}catch\{failed=true;\}/);
 assert.match(main,/try\{workforcePrivate\.clear\(\);\}catch\{failed=true;\}/);
 assert.match(main,/try\{homeAssistant\.clear\(\);\}catch\{failed=true;\}/);
 assert.match(main,/confirm:createHomeAssistantNativeConsent\(\{guard:broadcastGuard,dialog\}\)/);
 assert.match(main,/const homeAssistant=createHomeAssistantSession\(\{\s*scope:\(\)=>organizations\.selectedId===ACTIVE_ORGANIZATION\?broadcastScope\(\):null,\s*canProceed:\(\)=>organizations\.selectedId===ACTIVE_ORGANIZATION&&broadcastGuard\.canProceed\('advisory'\)&&!mall\(\)\.isPaused\(\)/);
 assert.match(main,/if\(choice\.response===1\)\{localSpeech\.clear\(\);localOcr\.clear\(\);scout\.clear\(\);layoutProfiles\.clear\(\);hub\.clearTaskTriageLink\(\);hub\.clearCoachingHistory\(\);academySkillLibrary\.clear\(\);hostCpu\.clear\(\);hostGpu\.clear\(\);hostGraphics\.clear\(\);resourceMcp\.clear\(\);ollamaVersion\.clear\(\);lmStudioInventory\.clear\(\);homeAssistant\.clear\(\);workforcePrivate\.clear\(\);organizations\.select\(id\);\}/);
 assert.match(main,/\.\.\.resourceMcp\.actions/);assert.match(main,/\.\.\.dockerInventory\.actions/);assert.match(main,/\.\.\.homeAssistant\.actions/);
 assert.match(main,/blocked:provider=>!broadcastShutdown\.canBegin\(\)/);assert.match(main,/if\(!broadcastShutdown\.beforeQuit\(event\)\)return;/);
 assert.match(main,/buttons:owner\?\['Keep app open','Quit with cleanup unverified'\]/);
 const rootActions=main.match(/const rootActions=\[([^\]]*)\]/)[1];
 for(const action of ['layoutProfilesList','layoutProfilePreview','layoutProfileRestore','harnessTaskTriageRetrospective','harnessTaskTriage','harnessCoachingRevisionPage','harnessCoachingRevisionCompare','ecosystem.academySkillPage','ecosystem.academySkillInspect','ecosystem.academyCasePreview','ecosystem.academyCaseRun','serverRoomCpu','serverRoomGpu','serverRoomVram','serverRoomNetwork','serverRoomGraphicsCapabilities','ollamaVersionReview','ollamaVersionDispatch','ollamaVersionCancel','lmStudioInventoryReview','lmStudioInventoryDispatch','lmStudioInventoryCancel','localOcrRun','localOcrCancel','localSpeechRun','localSpeechCancel','broadcastKick','resourceMcpReview','resourceMcpDispatch','resourceMcpCancel','dockerInventoryReview','dockerInventoryDispatch','dockerInventoryCancel','homeAssistantReview','homeAssistantDispatch','homeAssistantCancel','workforcePrivateReview','workforcePrivateDispatch','workforcePrivateCopy','workforcePrivateStatus','workforcePrivateStop'])assert.equal(rootActions.includes(action),false);assert.match(preload,/scopedCall:\(scope,name,\.\.\.args\)=>invoke\(scope,name,args\)/);
 const station=fs.readFileSync(path.join(__dirname,'../src/ui/app.mjs'),'utf8');
 assert.match(station,/const triageCurrent=\(\)=>id==='taskTriage'&&panelCurrent\(\)&&mountedRoute===routeEpoch&&mountedOperationEpoch===operationEpoch;/);
 assert.match(station,/if\(id==='taskTriage'&&!triageCurrent\(\)\)throw Error/);
 assert.match(station,/const coachingCurrent=\(\)=>id==='hr'&&panelCurrent\(\)&&mountedRoute===routeEpoch&&mountedOperationEpoch===operationEpoch;/);
 assert.match(station,/const coachingRead=id==='hr'&&\['harnessCoachingRevisionPage','harnessCoachingRevisionCompare'\]\.includes\(name\);\s*if\(coachingRead&&!coachingCurrent\(\)\)throw Error/);
 assert.match(station,/const skillCurrent=\(\)=>id==='ecosystem'&&panelCurrent\(\)&&mountedRoute===routeEpoch&&mountedOperationEpoch===operationEpoch;/);
 assert.match(station,/const skillRead=id==='ecosystem'&&\['ecosystem\.academySkillPage','ecosystem\.academySkillInspect'\]\.includes\(name\);\s*if\(skillRead&&!skillCurrent\(\)\)throw Error/);
 assert.match(station,/id==='server'&&\['dockerInventoryReview','dockerInventoryDispatch','resourceMcpReview','resourceMcpDispatch','homeAssistantReview','homeAssistantDispatch'\]\.includes\(name\)\)\&\&!panelCurrent\(\)/);
 assert.match(station,/id==='server'&&\['dockerInventoryCancel','resourceMcpCancel','homeAssistantCancel'\]\.includes\(name\)&&window\.mall\.scopedCall\)return window\.mall\.scopedCall\(mountedWorld,name,\.\.\.args\)/);
});
test('exact main cleanup function always attempts all services even if CPU timer cleanup throws',()=>{
 const main=fs.readFileSync(path.join(__dirname,'../src/desktop/main.js'),'utf8');
 const source=main.match(/^const clearBroadcast=(.*);$/m)?.[1];
 assert.ok(source);
 const names=['localSpeech','localOcr','scout','layoutProfiles','academySkillLibrary','academyCase','hostCpu','hostGpu','hostGraphics','resourceMcp','ollamaVersion','lmStudioInventory','dockerInventory','homeAssistant','workforcePrivate','hub','obs','broadcast','youtube','kick'];
 // Evaluate only the trusted, exact inline cleanup function with stubbed
 // bindings (no Electron/window/providers/network). Its static guard and
 // runtime ordering must survive a failure in any individual clear.
 for(const fail of [null,...names]){
   const calls=[];
   const bindings=names.map(name=>({[name==='hub'?'clearAdvisory':'clear'](){calls.push(name);if(name===fail)throw Error('synthetic cleanup failure');}}));
   const clear=Function(...names,'return ('+source+');')(...bindings);
   if(fail===null)assert.doesNotThrow(clear);
   else assert.throws(clear,/Broadcast cleanup could not be verified/);
   assert.deepEqual(calls,names);
 }
});
test('exact Harness review cleanup preserves prior clears and isolates new triage and coaching history failures',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../src/harness/desktop.js'),'utf8');
 assert.match(source,/clearTaskTriageLink\(\)\{this\.taskTriageLink\?\.clear\(\);\}/);assert.match(source,/clearCoachingHistory\(\)\{this\.coachingRevisionReview\?\.clear\(\);\}/);
 const body=source.match(/^  clearAdvisory\(\)\{(.*)\}$/m)?.[1];assert.ok(body);
 const clear=Function('return function(){'+body+'};')();
 const names=['toolPolicyReviews','taskTriageLink','coachingRevisionReview','advisoryController','semanticController','projectStateReplay','workspacePreview','citationReview','researchCollection'];
 for(const fail of [null,...names]){const calls=[];const self=Object.fromEntries(names.map(n=>[n,{clear(){calls.push(n);if(n===fail)throw Error('synthetic cleanup failure');}}]));self.toolPolicyEpoch=7;self.clearTaskTriageLink=function(){this.taskTriageLink?.clear();};self.clearCoachingHistory=function(){this.coachingRevisionReview?.clear();};
  if(fail===null)assert.doesNotThrow(()=>clear.call(self));else assert.throws(()=>clear.call(self),/Harness review cleanup could not be verified/);assert.deepEqual(calls,names);assert.equal(self.toolPolicyEpoch,8);
 }
});
test('clean or earlier uncertain approval cannot bypass newly observed unresolved cleanup',async()=>{
 let state={active:false,pending:false,failed:false},resolveWarn,warningCount=0,quits=0,prevented=0;
 const q=createBroadcastShutdown({clear(){},observe:()=>state,warn:()=>{warningCount++;return new Promise(r=>resolveWarn=r);},
   quit(){quits++;},now:()=>0,sleep:async()=>{}});
 const event={preventDefault(){prevented++;}};
 assert.equal(q.beforeQuit(event),true);assert.equal(q.canBegin(),false);
 state={active:false,pending:false,failed:true};
 assert.equal(q.beforeQuit(event),false);await tick();assert.equal(warningCount,1);assert.equal(q.canBegin(),false);
 resolveWarn(true);await tick();assert.equal(quits,1);assert.equal(q.beforeQuit(event),true);
 state={active:false,pending:true,failed:true};assert.equal(q.beforeQuit(event),false);await tick();assert.equal(warningCount,2);
 resolveWarn(false);await tick();assert.equal(q.canBegin(),true);assert.equal(quits,1);assert.equal(prevented,2);
});
