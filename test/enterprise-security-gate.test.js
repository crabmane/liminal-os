'use strict';
// Cross-workstream security integration: exercise the actual desktop action
// closures and organization recovery, using disposable SQLite profiles only.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {OrganizationRegistry}=require('../src/core/organizations');
const {Multiverse}=require('../src/core/multiverse');
const {HarnessHub}=require('../src/harness/desktop');
const {organizationRecoveryApi}=require('../src/desktop/organization-recovery-api');

test('recovered identical project/employee IDs do not revive source tickets, CRM revisions, draft review or tool approval',async t=>{
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'enterprise-security-gate-')));
 const cleanup=[];t.after(()=>{for(const close of cleanup.reverse())close();fs.rmSync(home,{recursive:true,force:true});});
 const registry=new OrganizationRegistry(path.join(home,'base'));
 const source=registry.create({name:'Source fixture'});registry.select(source.id);
 const worlds=new Multiverse(registry.profileFor(source.id));cleanup.push(()=>worlds.close());
 let callbacks=0,calls=0;
 const confirmation=async()=>{callbacks++;return true;};
 function desktop(w,guard=true){
   const hub=new HarnessHub({confirmCaptionExport:confirmation,confirmWebsiteExport:confirmation,
     ...(guard?{chat:async()=>{calls++;throw Error('Unexpected inference');}}:{})});
   cleanup.push(()=>hub.closeAll());
   const api=hub.actions(()=>({id:w.activeId,root:w.active.root,paused:w.active.isPaused()}));
   return {hub,api};
 }
 worlds.active.pause(false);
 const {hub,api}=desktop(worlds,false),p=api.harnessProjectCreate({name:'Shared historic project'});
 const {harness:h,runner}=hub.worlds.get('default');
 const agent=h.createAgent({name:'Local fixture',provider:{kind:'scripted',script:[
   {tool:{name:'write_file',arguments:{path:'approved.txt',content:'Private fixture'}}},{say:'done'}]}});
 const task=h.createTask({projectId:p.id,agentId:agent.id,title:'Pending write',goal:'Local approval'});
 await runner.idle();
 assert.equal(h.task(task.id).status,'approval',JSON.stringify(h.task(task.id)));
 const approval=h.approvals()[0];
 runner.stopAll();
 worlds.active.pause(true);
 const website={projectId:p.id,businessName:'Local business',headline:'Local draft',description:'Owner content',
   services:['One service'],cta:'Contact us',theme:'sea-glass'};
 const captions={projectId:p.id,cues:[{start:0,end:1000,text:'Owner caption'}]};
 const ws=api.harnessWebsiteList(),cs=api.harnessCaptionList();
 const wp=api.harnessWebsitePreview('default',ws.scope,website),cp=api.harnessCaptionPreview('default',cs.scope,captions);
 const empty=api.harnessCRM();
 const lead=api.harnessCRMChange('default',empty.scope,{op:'create',expectedRevision:empty.revision,
   company:'Private fixture company',stage:'lead',contact:'',followup:null,notes:'Local note'});
 const campaign=path.join(p.workspace,'campaign.md');fs.writeFileSync(campaign,'Owner draft');
 const c=api.harnessCampaignList(),draft=api.harnessCampaignPreview('default',c.scope,{projectId:p.id,file:'campaign.md'});
 const decision=api.harnessCampaignReview('default',c.scope,{ticket:draft.ticket,decision:'accepted-for-draft'});
 assert.equal(decision.decision,'accepted-for-draft');
 const held=api.harnessCampaignPreview('default',c.scope,{projectId:p.id,file:'campaign.md'});
 const target=path.join(home,'exports');fs.mkdirSync(target);
 const recover=organizationRecoveryApi({registry,activeId:source.id,worlds:()=>worlds,
  chooseExport:async()=>target,chooseImport:async()=>path.join(target,fs.readdirSync(target)[0]),confirm:async()=>true});
 await recover.organizationsExport();
 const recovered=await recover.organizationsRecover('Recovered fixture');
 assert.notEqual(recovered.id,source.id);
 assert.equal(registry.selectedId,source.id);
 const restored=new Multiverse(registry.profileFor(recovered.id));cleanup.push(()=>restored.close());
 assert.ok(restored.active.isPaused());
 const second=desktop(restored);
 // Open the normal selected-world runtime rather than instantiate another store.
 second.api.harnessState();
 const rh=second.hub.worlds.get('default').harness,rp=rh.project(p.id);
 assert.equal(rh.agent(agent.id).name,agent.name);
 assert.notEqual(p.workspace,rp.workspace);
 assert.equal(rh.task(task.id).status,'cancelled');
 assert.equal(rh.approval(approval.id).status,'void');
 assert.throws(()=>second.api.harnessDecide(approval.id,'approved'),/already void/);
 const newCRM=second.api.harnessCRM();
 assert.notEqual(newCRM.scope,lead.scope);
 assert.notEqual(newCRM.revision,lead.revision);
 assert.equal(newCRM.leads[0].id,lead.leads[0].id);
 assert.equal(newCRM.leads[0].company,'Private fixture company');
 assert.throws(()=>second.api.harnessCRMChange('default',newCRM.scope,{op:'archive',id:lead.leads[0].id,expectedRevision:lead.revision}),/changed/);
 assert.throws(()=>second.api.harnessCRMChange('default',lead.scope,{op:'archive',id:lead.leads[0].id,expectedRevision:newCRM.revision}),/changed/);
 const newWS=second.api.harnessWebsiteList(),newCS=second.api.harnessCaptionList(),newC=second.api.harnessCampaignList();
 await assert.rejects(second.api.harnessWebsiteSave('default',ws.scope,wp.ticket),/no longer held/);
 await assert.rejects(second.api.harnessCaptionSave('default',cs.scope,cp.ticket),/no longer held/);
 assert.throws(()=>second.api.harnessCampaignReview('default',newC.scope,{ticket:held.ticket,decision:'accepted-for-draft'}),/no longer held/);
 assert.throws(()=>second.api.harnessCampaignPreview('default',newC.scope,{projectId:p.id,file:'campaign.md'}),/Draft unavailable/);
 assert.equal(callbacks,0);
 const freshCaption=second.api.harnessCaptionPreview('default',newCS.scope,captions);
 assert.notEqual(freshCaption.ticket,cp.ticket);
 await assert.rejects(second.api.harnessCaptionSave('default',newCS.scope,wp.ticket),/no longer held/);
 await assert.rejects(second.api.harnessCaptionSave('default',newCS.scope,freshCaption.ticket),/no longer held/);
 // Explicitly resume the actual restored runner, which must still dispatch nothing.
 second.hub.resume('default');
 await second.hub.worlds.get('default').runner.idle();
 assert.equal(rh.task(task.id).status,'cancelled');
 assert.equal(rh.approval(approval.id).status,'void');
 assert.deepEqual(fs.readdirSync(rp.workspace),[]);
 const fresh=second.api.harnessWebsitePreview('default',newWS.scope,website);
 await assert.rejects(second.api.harnessWebsiteSave('default',newWS.scope,wp.ticket),/no longer held/);
 const reviewed=second.api.harnessWebsitePreview('default',newWS.scope,website);
 assert.equal(fresh.sha256,reviewed.sha256);
 const receipt=await second.api.harnessWebsiteSave('default',newWS.scope,reviewed.ticket);
 assert.equal(receipt.sha256,reviewed.sha256);
 assert.equal(fs.readFileSync(path.join(rp.workspace,'website-draft.html'),'utf8'),reviewed.text);
 assert.equal(callbacks,1);
 assert.equal(calls,0);
 assert.equal(h.approval(approval.id).status,'pending');
 assert.equal(fs.existsSync(path.join(p.workspace,'website-draft.html')),false);
 assert.equal(fs.readFileSync(campaign,'utf8'),'Owner draft');
 assert.equal(api.harnessCRM().revision,lead.revision);
});
