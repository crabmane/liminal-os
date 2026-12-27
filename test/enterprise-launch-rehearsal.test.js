'use strict';
// Offline, owner-controlled integration fixture, not AI research or publication.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {OrganizationRegistry}=require('../src/core/organizations'),{Multiverse}=require('../src/core/multiverse');
const {HarnessHub}=require('../src/harness/desktop'),providers=require('../src/harness/providers');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const settle=async r=>{for(let i=0;i<6;i++){await r.idle();await new Promise(ok=>setImmediate(ok));}};
test('offline launch rehearsal joins owner scope, four approved tasks, actual draft checks, review, usage and normal reopen',async t=>{
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'enterprise-launch-e2e-')));
 const registry=new OrganizationRegistry(path.join(home,'base')),org=registry.create({name:'Orchid launch fixture'});
 registry.select(org.id);let worlds=new Multiverse(registry.profileFor(org.id)),hub;
 const transcript=[];let allowPlan=false,allowWebsite=false;
 t.after(()=>{hub?.closeAll();worlds.close();fs.rmSync(home,{recursive:true,force:true});});
 const open=()=>{hub=new HarnessHub({confirmLaunchPlan:async()=>{transcript.push('plan');return allowPlan;},
   confirmWebsiteExport:async()=>{transcript.push('website');return allowWebsite;},
   chat:async(c,r)=>{assert.equal(c.kind,'scripted','no external provider permitted');return providers.chat(c,r);}});
   return hub.actions(()=>({id:worlds.activeId,root:worlds.active.root,paused:worlds.active.isPaused()}));};
 worlds.active.pause(false);
 let api=open();
 const worldId=worlds.activeId,p=api.harnessProjectCreate({name:'Orchid local launch'}),{harness:h,runner}=hub.worlds.get(worldId);
 const brief='Orchid owner fixture: a local notebook for gardeners. Audience and demand unverified.';
 // Owner-supplied local source; the four outputs themselves must be written by the runner.
 fs.writeFileSync(path.join(p.workspace,'owner-brief.md'),brief,{flag:'wx'});
 const knowledge=api.harnessKnowledgeCreate(worldId,{projectId:p.id,scope:'project',ownerId:p.id,kind:'brief',title:'Orchid owner fixture',body:brief,approved:true});
 const files={
   research:{read:['owner-brief.md'],file:'research.md',body:'# Scripted research fixture\nOwner brief: local gardener notebook. Demand unknown; no external research performed.\n'},
   campaign:{read:['research.md'],file:'campaign.md',body:'# Scripted campaign draft\nProposed audience: gardeners (unverified). Message: record observations. No outreach.\n'},
   website:{read:['campaign.md'],file:'index.html',body:'<!doctype html><html lang="en"><title>Orchid draft</title><h1>Local gardener notebook</h1><p>Scripted fixture, not published.</p></html>\n'},
   review:{read:['research.md','campaign.md','index.html'],file:'review.md',body:'# Scripted review fixture\nLocal artifacts only. Owner must review and run checks; no approval or publication claimed.\n'}
 };
 const input={name:'Orchid local launch',projectId:p.id,objective:'Orchid local gardener notebook draft'};
 for(const [role,x] of Object.entries(files)){
   // Custom fixed scripts are deliberately configured by the trusted test Harness.
   // Renderer agent creation only exposes the built-in scripted demo.
   input[role]=h.createAgent({name:role,provider:{kind:'scripted',script:[...x.read.map(file=>({tool:{name:'read_file',arguments:{path:file}}})),{tool:{name:'write_file',arguments:{path:x.file,content:x.body}}},{say:'Scripted fixture complete; not AI'}]}}).id;
 }
 const plan=api.harnessLaunchPreview(worldId,input);assert.equal(await api.harnessLaunchSave(worldId,input,plan.fingerprint),null);
 assert.equal(h.automation.list().length,0);allowPlan=true;
 const workflow=await api.harnessLaunchSave(worldId,input,plan.fingerprint);
 assert.equal(workflow.enabled,false);assert.equal(workflow.trigger,null);assert.equal(workflow.schedule,null);
 const runId=api.harnessWorkflowRun(workflow.id,'').id;
 assert.equal(api.harnessWorkflowRunDetail(runId).steps[0].status,'waiting');assert.equal(api.harnessState().tasks.length,0);
 api.harnessWorkflowDecide(runId,'intake','approved');
 for(const [role,x] of Object.entries(files)){
   await settle(runner);
   const step=api.harnessWorkflowRunDetail(runId).steps.find(s=>s.id===role);
   const pending=api.harnessState().approvals;assert.equal(pending.length,1);assert.equal(pending[0].taskId,step.taskId);
   assert.equal(fs.existsSync(path.join(p.workspace,x.file)),false);
   const detail=api.harnessTask(step.taskId);assert.equal(detail.task.status,'approval');
   assert.equal(detail.calls.filter(c=>c.tool==='read_file').length,x.read.length);
   assert.ok(api.harnessEvents({taskId:step.taskId,limit:100}).some(e=>e.type==='memory.business-context'&&e.data.references[knowledge.id]));
   api.harnessDecide(pending[0].id,'approved');await settle(runner);
   assert.equal(fs.readFileSync(path.join(p.workspace,x.file),'utf8'),x.body);
 }
 assert.equal(api.harnessWorkflowRunDetail(runId).steps.find(s=>s.id==='accept').status,'waiting');
 const list=api.harnessCampaignList(),campaign=api.harnessCampaignPreview(worldId,list.scope,{projectId:p.id,file:'campaign.md'});
 assert.equal(campaign.sha256,sha(Buffer.from(files.campaign.body)));
 assert.equal(api.harnessCampaignReview(worldId,list.scope,{ticket:campaign.ticket,decision:'accepted-for-draft'}).decision,'accepted-for-draft');
 const website={projectId:p.id,businessName:'Orchid fixture',headline:'Local gardener notebook',description:'Owner-authored fixture, unpublished.',services:['Record observations'],cta:'Learn more',theme:'sea-glass'};
 let ws=api.harnessWebsiteList(),preview=api.harnessWebsitePreview(worldId,ws.scope,website);
 assert.equal(await api.harnessWebsiteSave(worldId,ws.scope,preview.ticket),null);
 assert.equal(fs.existsSync(path.join(p.workspace,'website-draft.html')),false);
 allowWebsite=true;preview=api.harnessWebsitePreview(worldId,ws.scope,website);
 const receipt=await api.harnessWebsiteSave(worldId,ws.scope,preview.ticket);
 assert.equal(sha(fs.readFileSync(path.join(p.workspace,'website-draft.html'))),receipt.sha256);
 // Native check definition is not exposed through the renderer. Trusted fixture
 // defines a node check; the owner invokes it via the ordinary Lab API.
 const expected=Object.fromEntries(Object.values(files).map(x=>[x.file,sha(Buffer.from(x.body))]));expected['website-draft.html']=receipt.sha256;
 const check=h.dev.saveCheck(null,{projectId:p.id,name:'actual-draft-bytes',program:'node',args:['-e',
   'let v=process.argv.slice(1);while(v.length)require("assert").equal(require("crypto").createHash("sha256").update(require("fs").readFileSync(v.shift())).digest("hex"),v.shift());',...Object.entries(expected).flat()]});
 const checkRun=api.harnessCheckRun(check.id);
 for(let i=0;i<1000;i++){if(['passed','failed','cancelled'].includes(api.harnessCheckRunDetail(checkRun.id).status))break;await new Promise(ok=>setTimeout(ok,10));}
 assert.equal(api.harnessCheckRunDetail(checkRun.id).status,'passed');
 const evidenceList=api.harnessEngineeringEvidenceList(),e=api.harnessEngineeringEvidence(worldId,evidenceList.scope,p.id);
 assert.equal(e.pendingApprovals,0);assert.equal(e.checks[0].outcome,'passed');assert.equal(e.releaseReady,false);assert.equal(e.sourceRevisionVerified,false);
 api.harnessWorkflowDecide(runId,'accept','approved');assert.equal(api.harnessWorkflowRunDetail(runId).status,'done');
 const usage=api.harnessUsage();assert.equal(usage.projects[p.id].done,4);assert.equal(usage.projects[p.id].tokensIn,0);assert.equal(usage.projects[p.id].tokensOut,0);assert.equal(usage.modelUsage.scriptedSteps,14);assert.deepEqual(usage.modelUsage.models,[]);assert.equal(usage.modelUsage.apiCost,null);
 assert.deepEqual(transcript,['plan','plan','website','website']);
 hub.closeAll();worlds.close();worlds=new Multiverse(registry.profileFor(org.id));worlds.active.pause(true);api=open();
 assert.equal(api.harnessWorkflowRunDetail(runId).status,'done');assert.equal(api.harnessUsage().projects[p.id].done,4);
 for(const x of Object.values(files))assert.equal(fs.readFileSync(path.join(p.workspace,x.file),'utf8'),x.body);
 const c=api.harnessCampaignList();assert.equal(api.harnessCampaignPreview(worldId,c.scope,{projectId:p.id,file:'campaign.md'}).previous.current,true);
 const el=api.harnessEngineeringEvidenceList();assert.equal(api.harnessEngineeringEvidence(worldId,el.scope,p.id).checks[0].outcome,'passed');
 assert.equal(sha(fs.readFileSync(path.join(p.workspace,'website-draft.html'))),receipt.sha256);
});
