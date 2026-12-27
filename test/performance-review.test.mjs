import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
const require=createRequire(import.meta.url);
const { tempDir }=require('./tempdir');
const { Harness, }=require('../src/harness');
const { HarnessHub }=require('../src/harness/desktop');
const { Runner }=require('../src/harness/runner');
const { Multiverse }=require('../src/core/multiverse');
const { exportBackup,restoreBackup }=require('../src/core/backup');
const { performanceView,acceptPerformance }=require('../src/harness/performance');

const scripted=(...script)=>({kind:'scripted',script});
const taskInput=(agent,project,title)=>({agentId:agent.id,projectId:project.id,title,goal:'Run the authorized local task.'});
const wait=async(fn,label)=>{
  for(let i=0;i<800;i++){const result=fn();if(result)return result;await new Promise(r=>setTimeout(r,5));}
  assert.fail(label);
};
const approve=async(h,t,tool,decision='approved')=>{
  const a=await wait(()=>h.approvals().find(p=>p.taskId===t.id&&p.tool===tool),'pending '+tool);
  h.decide(a.id,decision);return a.id;
};
const request=c=>({agentId:c.agentId,taskId:c.taskId,checkRunId:c.checkRunId,fingerprint:c.fingerprint});
const nodeCheck=(program)=>({program:'node',args:['-e',program],ask:true});

test('actual HR accepts one completed task tied to its approved passed file check, with no progression from text, failed, denied or unbound work',async t=>{
  keepGlobals(t,'window','document');
  const root=tempDir('liminal-performance-'), worlds=new Multiverse(path.join(root,'source'));
  let hub=new HarnessHub(), world={id:'performance',root:worlds.active.root,paused:false};
  let api=hub.actions(()=>world), h=hub.open(world.id,world.root).harness;
  t.after(()=>{hub.closeAll();worlds.close();});
  const p=h.createProject({name:'Evidence workspace'});
  const written=path.join(p.workspace,'evidence.txt');
  const passed=h.dev.saveCheck(null,{projectId:p.id,name:'verify',...nodeCheck("const fs=require('fs');if(fs.readFileSync('evidence.txt','utf8')!=='verified')process.exit(1);console.log('verified exact file')")});
  h.dev.saveCheck(null,{projectId:p.id,name:'fail',...nodeCheck("process.exit(1)")});
  const lead=h.createAgent({name:'Lead',profession:'Engineer',provider:scripted({say:'Only text, nothing checked.'})});
  const checked=h.hr.hire({leadId:lead.id,name:'Rae',profession:'Engineer'},()=>scripted(
    {tool:{name:'write_file',arguments:{path:'evidence.txt',content:'verified'}}},
    {tool:{name:'run_check',arguments:{name:'verify'}}},{say:'File and check completed.'}));
  const failed=h.hr.hire({leadId:lead.id,name:'Fail',profession:'Engineer'},()=>scripted({tool:{name:'run_check',arguments:{name:'fail'}}},{say:'Reported failure.'}));
  const denied=h.hr.hire({leadId:lead.id,name:'Denied',profession:'Engineer'},()=>scripted({tool:{name:'run_check',arguments:{name:'verify'}}},{say:'The check was denied.'}));
  const initial=h.agent(checked.id);
  const work=h.createTask(taskInput(checked,p,'Checked artifact'));
  const onlyText=h.createTask(taskInput(lead,p,'Text not evidence'));
  const failing=h.createTask(taskInput(failed,p,'Failed check'));
  const refusing=h.createTask(taskInput(denied,p,'Denied check'));
  assert.equal(fs.existsSync(written),false);
  await approve(h,work,'write_file');
  const approvalId=await approve(h,work,'run_check');
  await approve(h,failing,'run_check');
  await approve(h,refusing,'run_check','denied');
  await wait(()=>[work,onlyText,failing,refusing].every(x=>h.task(x.id).status==='done'),'tasks finished');
  assert.equal(fs.readFileSync(written,'utf8'),'verified');
  const r=h.dev.checkRuns({checkId:passed.id}).find(run=>run.taskId===work.id);
  assert.equal(r.status,'passed');assert.equal(r.exitCode,0);assert.match(r.output,/verified exact file/);
  assert.equal(h.approval(approvalId).status,'used');
  assert.equal(performanceView(h,lead.id).candidates.length,0);
  assert.equal(performanceView(h,failed.id).candidates.length,0);
  assert.equal(performanceView(h,denied.id).candidates.length,0);

  // An actual but unrelated user check is not employee evidence.
  const unrelated=await h.dev.startCheck(passed.id,{by:'user'}).done;
  assert.equal(unrelated.status,'passed');
  const view=performanceView(h,checked.id), c=view.candidates[0];
  assert.equal(view.acceptedTotal,0,'completion and passing tests do not auto-award acceptance');
  assert.equal(view.candidates.length,1);
  assert.equal(c.taskId,work.id);assert.equal(c.checkRunId,r.id);assert.equal(c.approvalId,approvalId);
  assert.equal(c.scripted,true);
  assert.throws(()=>acceptPerformance(h,{...request(c),agentId:lead.id}),/not eligible/i);
  assert.throws(()=>acceptPerformance(h,{...request(c),checkRunId:unrelated.id}),/not eligible/i);
  assert.throws(()=>acceptPerformance(h,{...request(c),fingerprint:'0'.repeat(64)}),/not eligible/i);
  assert.throws(()=>acceptPerformance(h,{...request(c),xp:100}),/Review an exact checked task/);
  // Altering data after preview must invalidate the exact acceptance; only restored
  // original check output requalifies the original receipt in this disposable test.
  h.run('UPDATE check_runs SET output=? WHERE id=?','changed',r.id);
  assert.throws(()=>acceptPerformance(h,request(c)),/evidence changed/i);
  h.run('UPDATE check_runs SET output=? WHERE id=?',r.output,r.id);

  // Actual Electronic HR entry and explicit button, not a backend-only demonstration.
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  window.mall={call:async(name,...args)=>name==='summary'?{worldId:world.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],paused:false,events:[]}:api[name](...args),onUpdate(){},onHarness(){}};
  await import('../src/ui/app.mjs?performance-review');
  const panel=document.getElementById('panel');
  const button=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const named=label=>panel.querySelector('button[aria-label="'+label+'"]');
  const open=async()=>{
    document.querySelector('#district-strip [data-district="residential"]').click();
    button('HR Department').click();
    const b=await wait(()=>named('Review performance for Rae'),'performance controls in HR');b.click();
  };
  await wait(()=>document.querySelector('#district-strip [data-district="residential"]'),'map');
  await open();
  const accept=await wait(()=>named('Accept checked task: Checked artifact'),'actual evidence card');
  const card=panel.querySelector('[data-review-task="'+work.id+'"]');
  assert.match(card.textContent,/verified exact file/);
  assert.match(card.textContent,/Contains scripted steps \(not AI\)/);
  assert.equal(api.harnessPerformance(checked.id).acceptedTotal,0);
  assert.match(panel.querySelector('[data-performance-agent="'+checked.id+'"]').textContent,/Recommended rank: Intern/);
  assert.match(panel.querySelector('[data-performance-agent="'+checked.id+'"]').textContent,/0 verified-work experience points/);
  accept.click();
  await wait(()=>panel.querySelector('[data-performance-agent="'+checked.id+'"]')?.textContent.includes('1 owner-accepted checked task'),'saved actual review');
  const rank=api.harnessPerformance(checked.id).progression;
  assert.equal(rank.experiencePoints,100);assert.equal(rank.rankRecommendation,'Intern');
  assert.equal(rank.acceptedScriptedTotal,1);assert.equal(rank.nextRank.acceptedTasksRemaining,1);
  assert.match(panel.querySelector('[data-performance-agent="'+checked.id+'"]').textContent,/100 verified-work experience points/);
  const saved=performanceView(h,checked.id);
  assert.equal(saved.acceptedTotal,1);assert.equal(saved.accepted[0].taskId,work.id);assert.equal(saved.candidates.length,0);
  assert.throws(()=>acceptPerformance(h,request(c)),/already has an accepted review/);
  assert.equal(h.events.list({limit:1000}).filter(e=>e.type==='performance.accepted').length,1);
  assert.equal(h.agent(checked.id).providerLabel,initial.providerLabel);
  assert.equal(h.agent(checked.id).profession,initial.profession);
  assert.equal(h.tasks().length,4,'acceptance creates no tasks');
  assert.equal(h.approvals().length,0,'acceptance creates no tool approval');

  // Normal restart and former employee historical desk.
  hub.closeAll();hub=new HarnessHub();api=hub.actions(()=>world);h=hub.open(world.id,world.root).harness;
  assert.deepEqual(performanceView(h,checked.id),saved);
  h.hr.fire(h.hr.review(checked.id));
  assert.equal(performanceView(h,checked.id).former,true);
  assert.equal(performanceView(h,checked.id).acceptedTotal,1);
  assert.throws(()=>acceptPerformance(h,request(c)),/no longer on staff/);
  await open();
  await wait(()=>panel.querySelector('[data-performance-agent="'+checked.id+'"]')?.textContent.includes('Former employee: historical reviews only'),'former review history remains read-only');

  // Actually run enough subsequent user checks to invoke the normal cache-pruning path.
  // The original exact linked event, approved call and task survive even if its detail row is pruned.
  for(let i=0;i<30;i++)assert.equal((await h.dev.startCheck(passed.id,{by:'user'}).done).status,'passed');
  assert.equal(h.get('SELECT 1 FROM check_runs WHERE id=?',r.id),undefined);
  const retained=performanceView(h,checked.id);
  assert.equal(retained.acceptedTotal,1);
  assert.equal(retained.accepted[0].detailRetained,false);
  assert.equal(retained.accepted[0].eventId,saved.accepted[0].eventId);
  // A duplicate imported or corrupt event must never award two accepted records.
  const prior=h.events.list({limit:1000}).find(e=>e.type==='performance.accepted');
  h.events.append('performance.accepted',prior.data,{agentId:checked.id,taskId:work.id});
  const dedup=performanceView(h,checked.id);
  assert.equal(dedup.acceptedTotal,1);assert.equal(dedup.invalidRecords,1);assert.equal(dedup.accepted[0].eventId,prior.id);

  const archive=exportBackup(worlds.active,root), dest=restoreBackup(archive.folder,path.join(root,'restored'));
  const next=new Harness(path.join(dest,'harness'));t.after(()=>next.close());
  const restored=performanceView(next,checked.id);
  assert.deepEqual(restored,dedup);
  assert.equal(next.agent(checked.id).firedAt!=null,true);
  assert.throws(()=>acceptPerformance(next,request(c)),/no longer on staff/);
  next.hr.rehire(checked.id,next.agent(checked.id).employmentVersion);
  assert.equal(performanceView(next,checked.id).acceptedTotal,1);
  assert.throws(()=>acceptPerformance(next,request(c)),/already has an accepted review/);
  assert.equal(next.tasks().length,4);
});

test('a completed check with no per-call approval and old unlinked evidence cannot be accepted',async t=>{
  const root=tempDir('liminal-performance-unlinked-'),h=new Harness(root),r=new Runner(h);
  t.after(()=>{r.close();h.close();});
  const p=h.createProject({name:'No approval project'});
  const check=h.dev.saveCheck(null,{projectId:p.id,name:'lint',program:'node',args:['-e','process.exit(0)'],ask:false});
  const a=h.createAgent({name:'No approval',provider:scripted({tool:{name:'run_check',arguments:{name:'lint'}}},{say:'Done.'})});
  r.start();
  const task=h.createTask(taskInput(a,p,'Unchecked acceptance'));
  await wait(()=>h.task(task.id).status==='done','actual unapproved configured check finished');
  const run=h.dev.checkRuns({checkId:check.id})[0];assert.equal(run.status,'passed');
  assert.equal(performanceView(h,a.id).candidates.length,0);
  // A current agent-labeled invocation without the exact call identity now
  // refuses before spawn. Preserve the old unlinked-evidence negative case
  // using a genuinely completed owner check and the historical unlinked
  // agent metadata shape in this disposable fixture (not a current dispatch).
  const priorRunCount=h.dev.checkRuns({checkId:check.id}).length;assert.throws(()=>h.dev.startCheck(check.id,{by:'agent',taskId:task.id}),/employee tool policy/);
  assert.equal(h.dev.checkRuns({checkId:check.id}).length,priorRunCount);
  const historical=await h.dev.startCheck(check.id,{by:'user'}).done;assert.equal(historical.status,'passed');
  h.run("UPDATE check_runs SET by='agent',task_id=? WHERE id=?",task.id,historical.id);
  const receipts=h.events.list({limit:1000}).filter(e=>e.type==='check.run'&&e.data.runId===historical.id);assert.equal(receipts.length,2);
  for(const e of receipts){assert.equal(e.data.by,'user');assert.equal(e.taskId,null);assert.equal(e.data.callId,undefined);h.run('UPDATE events SET data=? WHERE id=?',JSON.stringify({...e.data,by:'agent'}),e.id);}
  const unlinked=h.dev.checkRun(historical.id);assert.equal(unlinked.by,'agent');assert.equal(unlinked.taskId,task.id);assert.equal(unlinked.status,'passed');
  assert.equal(performanceView(h,a.id).candidates.length,0);
  assert.equal(performanceView(h,a.id).acceptedTotal,0);
});
