import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require=createRequire(import.meta.url);
const { HarnessHub }=require('../src/harness/desktop.js');
const { Harness }=require('../src/harness');
const { Multiverse }=require('../src/core/multiverse');
const { exportBackup,restoreBackup }=require('../src/core/backup');
const { tempDir }=require('./tempdir.js');
const until=async(fn,label)=>{
  for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}
  assert.fail(label);
};

async function fixture(t){
  const parent=tempDir('liminal-graph-'), worlds=new Multiverse(path.join(parent,'world'));
  const hub=new HarnessHub(), world={id:'graph-world',root:worlds.active.root,paused:false};
  t.after(()=>{hub.closeAll();worlds.close();});
  const api=hub.actions(()=>world);
  const agent=api.harnessAgentCreate({name:'Basil',profession:'Archivist',provider:{kind:'scripted'}});
  const stranger=api.harnessAgentCreate({name:'Hazel',profession:'Engineer',provider:{kind:'scripted'}});
  const project=api.harnessProjectCreate({name:'Library'});
  const privateProject=api.harnessProjectCreate({name:'Hidden project'});
  const task=api.harnessTaskCreate({agentId:agent.id,projectId:project.id,title:'Filing report',goal:'Write the colony log.'});
  const approval=await until(()=>api.harnessState().approvals.find(a=>a.taskId===task.id&&a.status==='pending'),'exact task approval');
  const file=path.join(world.root,'harness','workspaces',project.folder,'colony-log.md');
  assert.equal(fs.existsSync(file),false);
  api.harnessDecide(approval.id,'approved');
  await until(()=>api.harnessTask(task.id).task.status==='done','approved task finished');
  assert.match(fs.readFileSync(file,'utf8'),/scripted demo \(not AI\)/);
  const report=await until(()=>api.harnessMemories({scope:'project',ownerId:project.id}).memories.find(m=>m.taskId===task.id),'actual report');
  const h=hub.open(world.id,world.root).harness;
  const note=api.harnessMemoryCreate({scope:'project',ownerId:project.id,title:'Filing instructions',body:'private body fragment'});
  const hidden=api.harnessMemoryCreate({scope:'project',ownerId:privateProject.id,title:'Filing secret record',body:'sensitive other-scope body'});
  return {parent,worlds,hub,world,api,h,agent,stranger,project,privateProject,task,report,note,hidden};
}
const graphQuery=project=>({scope:'project',ownerId:project.id,q:'filing',limit:12,offset:0});

test('local graph follows exact stored links, refuses broad/foreign references, pages, reopens and survives safe backup',async t=>{
  const {parent,worlds,hub,world,api,h,agent,stranger,project,privateProject,task,report,note,hidden}=await fixture(t);
  const q=graphQuery(project);
  const before=h.events.list({limit:1000});
  const graph=api.harnessKnowledgeGraph(q);
  assert.equal(graph.format,'liminal-knowledge-graph/1');
  assert.equal(graph.total,2);
  const owner='project:'+project.id, rn='memory:'+report.id, nn='memory:'+note.id, tn='task:'+task.id, an='agent:'+agent.id;
  assert.deepEqual(graph.nodes.map(n=>n.id).sort(),[owner,rn,nn,tn,an].sort());
  assert.deepEqual(graph.edges.map(e=>[e.from,e.to,e.relation]).sort(),[
    [rn,owner,'stored-in'],[nn,owner,'stored-in'],[rn,tn,'report-of'],
    [tn,an,'assigned-agent'],[tn,owner,'assigned-project']
  ].sort());
  const serialized=JSON.stringify(graph);
  assert.ok(!serialized.includes('private body fragment')&&!serialized.includes('No model was used'));
  assert.ok(!serialized.includes(hidden.id)&&!serialized.includes(privateProject.id)&&!serialized.includes(stranger.id));
  for(const n of graph.nodes)assert.ok(!Object.hasOwn(n,'body')&&!Object.hasOwn(n,'result')&&!Object.hasOwn(n,'provider'));
  assert.deepEqual(h.events.list({limit:1000}),before);
  assert.deepEqual(api.harnessKnowledgeGraph({...q,limit:1}).nodes.filter(n=>n.kind==='memory').length,1);
  const second=api.harnessKnowledgeGraph({...q,limit:1,offset:1});
  assert.equal(second.total,2);
  assert.notEqual(second.nodes.find(n=>n.kind==='memory').id,api.harnessKnowledgeGraph({...q,limit:1}).nodes.find(n=>n.kind==='memory').id);
  assert.equal(api.harnessKnowledgeGraph({...q,q:'!?!'}).total,0);
  assert.equal(api.harnessKnowledgeGraph({...q,q:'private body'}).total,1,'reuse the existing FTS content index without returning bodies');
  for(const bad of [{},{scope:'all'},{scope:'project'},{scope:'colony',ownerId:project.id},
    {...q,limit:21},{...q,offset:-1},{...q,q:'a'.repeat(201)},{...q,agentId:agent.id}])assert.throws(()=>api.harnessKnowledgeGraph(bad));
  // Foreign/fabricated references are not traversed, even though the owner may see
  // the memory row itself. An import must not impersonate a locally recorded report.
  const fake=(ownerId,agentId,source='task')=>h.memory.create({scope:'project',ownerId,title:'Filing invalid',body:'test',source,agentId,taskId:task.id});
  const wrongAgent=fake(project.id,stranger.id), wrongProject=fake(privateProject.id,agent.id), imported=fake(project.id,agent.id,'import');
  const badGraph=api.harnessKnowledgeGraph(q);
  assert.ok(badGraph.nodes.some(n=>n.id==='memory:'+wrongAgent.id));
  assert.ok(badGraph.nodes.some(n=>n.id==='memory:'+imported.id));
  for(const m of [wrongAgent,imported])assert.deepEqual(badGraph.edges.filter(e=>e.from==='memory:'+m.id).map(e=>e.relation),['stored-in']);
  const foreign=api.harnessKnowledgeGraph(graphQuery(privateProject));
  assert.ok(foreign.nodes.some(n=>n.id==='memory:'+wrongProject.id));
  assert.ok(!foreign.nodes.some(n=>n.id===tn||n.id===an));
  const agentNote=h.memory.create({scope:'agent',ownerId:agent.id,title:'Filing personal',body:'local note',source:'agent',agentId:agent.id,taskId:task.id});
  const personal=api.harnessKnowledgeGraph({scope:'agent',ownerId:agent.id,q:'filing'});
  assert.ok(personal.edges.some(e=>e.from==='memory:'+agentNote.id&&e.to===tn&&e.relation==='saved-during'));
  assert.ok(!personal.nodes.some(n=>n.kind==='project'),'self scope does not traverse into project metadata');
  for(let i=0;i<25;i++)api.harnessMemoryCreate({scope:'project',ownerId:project.id,title:'Filing extra '+i,body:'indexed text'});
  const capped=api.harnessKnowledgeGraph({...q,limit:20});
  assert.equal(capped.nodes.filter(n=>n.kind==='memory').length,20);
  assert.equal(capped.total,29);
  assert.ok(capped.nodes.length<=61&&capped.edges.length<=80);
  const last=api.harnessKnowledgeGraph({...q,limit:20,offset:20});
  assert.equal(last.nodes.filter(n=>n.kind==='memory').length,9);
  assert.equal(new Set([...capped.nodes,...last.nodes].filter(n=>n.kind==='memory').map(n=>n.id)).size,29);
  // The graph uses authoritative existing tables, not a duplicated persistent graph.
  const stable=api.harnessKnowledgeGraph(q), reportQuery={...q,q:'report'};
  const reportGraph=api.harnessKnowledgeGraph(reportQuery);
  assert.ok(reportGraph.nodes.some(n=>n.id===rn)&&reportGraph.nodes.some(n=>n.id===tn));
  hub.close(world.id);
  assert.deepEqual(api.harnessKnowledgeGraph(q),stable);
  assert.deepEqual(api.harnessKnowledgeGraph(reportQuery),reportGraph);
  const archive=exportBackup(worlds.active,parent);
  const restored=restoreBackup(archive.folder,path.join(parent,'restored'));
  const next=new Harness(path.join(restored,'harness'));t.after(()=>next.close());
  assert.deepEqual(next.memory.knowledgeGraph(q),stable);
  assert.deepEqual(next.memory.knowledgeGraph(reportQuery),reportGraph);
  assert.equal(next.task(task.id).status,'done');
  assert.equal(next.approvals().length,0);
  assert.equal(fs.existsSync(path.join(next.project(project.id).workspace,'colony-log.md')),false);
  assert.equal(next.memory.history(report.id)[0].citation.status,'task-original-match');
  api.harnessMemoryDelete(report.id);
  assert.ok(!api.harnessKnowledgeGraph(reportQuery).nodes.some(n=>n.id===rn||n.id===tn));
});

test('physical Archive opens an explicit scoped graph and a selected real citation without dispatch or writes',async t=>{
  keepGlobals(t,'window','document');
  const {hub,world,api,h,project,privateProject,task,report,hidden}=await fixture(t);
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  const requests=[];
  let delay=false,release;
  window.mall={
    call:async(name,...args)=>{
      if(name==='summary')return {worldId:world.id,worldLabel:'Library',projects:[],receipts:[],jobs:[],paused:false,events:[]};
      if(name==='harnessKnowledgeGraph'){
        requests.push(args[0]);
        if(delay){
          delay=false;
          const actual=api[name](...args);
          return new Promise(resolve=>{release=()=>resolve(actual);});
        }
      }
      if(Object.hasOwn(api,name))return api[name](...args);
      throw Error('unexpected '+name);
    },onUpdate:()=>{},onHarness:()=>{},
  };
  await import('../src/ui/app.mjs?knowledge-graph');
  const panel=document.getElementById('panel');
  const btn=(label,scope=panel)=>[...scope.querySelectorAll('button')].find(b=>b.textContent===label);
  const choose=(label,value)=>{
    const sel=panel.querySelector('[aria-label="'+label+'"]');
    sel.querySelector('option[selected]')?.removeAttribute('selected');
    sel.querySelector('[value="'+value+'"]').selected=true;
    sel.dispatchEvent(new window.Event('change'));
  };
  const query=v=>{const x=panel.querySelector('[aria-label="Graph search"]');x.value=v;x.dispatchEvent(new window.Event('input'));};
  await until(()=>document.querySelector('#district-strip [data-district="archive"]'),'Archive district');
  document.querySelector('#district-strip [data-district="archive"]').click();
  btn('Memory Archive').click();
  const section=await until(()=>panel.querySelector('[data-knowledge-graph]'),'knowledge graph');
  assert.equal(requests.length,0,'do not load data just by opening the Archive');
  choose('Graph scope','project');
  assert.equal(btn('Load evidence graph',section).disabled,true,'require exact project');
  choose('Graph owner',project.id);
  query('filing');
  const before=h.events.list({limit:1000});
  btn('Load evidence graph',section).click();
  const reportNode=await until(()=>section.querySelector('[data-knowledge-node="memory:'+report.id+'"]'),'real report node');
  assert.deepEqual(requests,[graphQuery(project)]);
  assert.ok(section.querySelector('[data-knowledge-edge="report-of"]'));
  assert.match(section.textContent,/Filing report · recorded report link · Filing report/);
  assert.ok(section.querySelector('[data-knowledge-node="task:'+task.id+'"]'));
  assert.ok(!section.querySelector('[data-knowledge-node="memory:'+hidden.id+'"]'));
  assert.doesNotMatch(section.textContent,/private body fragment|No model was used|Hidden project · belongs to project/);
  assert.ok(reportNode.textContent.includes('recorded origin: task'));
  // Changing the exact owner discards even an in-flight response for the old scope.
  delay=true;
  btn('Load evidence graph',section).click();
  await until(()=>release,'pending actual graph response');
  choose('Graph owner',privateProject.id);
  release();
  await new Promise(r=>setTimeout(r,10));
  assert.equal(section.querySelectorAll('[data-knowledge-node]').length,0);
  assert.equal(requests.length,2);
  btn('Load evidence graph',section).click();
  await until(()=>section.querySelector('[data-knowledge-node="memory:'+hidden.id+'"]'),'selected other scope only');
  assert.ok(!section.querySelector('[data-knowledge-node="memory:'+report.id+'"]'));
  choose('Graph owner',project.id);
  btn('Load evidence graph',section).click();
  const again=await until(()=>section.querySelector('[data-knowledge-node="memory:'+report.id+'"]'),'chosen project report recovered');
  btn('Inspect citation',again).click();
  const shown=await until(()=>panel.querySelector('[data-open-memory="'+report.id+'"]'),'exact citation detail');
  assert.match(shown.textContent,/Original revision matches the archived result and title of a completed local task/);
  assert.match(shown.textContent,/No model was used/);
  assert.deepEqual(h.events.list({limit:1000}),before);
});
