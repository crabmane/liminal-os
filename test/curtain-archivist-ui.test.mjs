import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {HarnessHub} from '../src/harness/desktop.js';
import {LIMITS} from '../src/harness/curtain-archivist.js';

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'curtain-archivist-'));
  const hub=new HarnessHub({chat:async()=>assert.fail('No inference or dispatch')});
  t.after(()=>{hub.closeAll();fs.rmSync(root,{recursive:true,force:true});});
  let active='one';
  const directory=id=>path.join(root,id);
  fs.mkdirSync(directory('one'));fs.mkdirSync(directory('two'));
  const api=hub.actions(()=>({id:active,root:directory(active),paused:true}));
  const select=id=>{active=id;};
  function world(label){
    const project=api.harnessProjectCreate({name:label+' actual project'});
    const empty=api.harnessProjectCreate({name:label+' no task rows'});
    const agent=api.harnessAgentCreate({name:label+' owner agent',provider:{kind:'scripted'}});
    const h=hub.worlds.get(active).harness;
    const task=(title,status='queued')=>{
      const row=api.harnessTaskCreate({projectId:project.id,agentId:agent.id,title,goal:'private raw goal fixture'});
      if(status!=='queued')h.setStatus(row.id,status);
      return row;
    };
    return {h,project,empty,task};
  }
  return{hub,api,select,world,current:()=>active};
}
test('bounded projection reads real old/blocked/failed and empty project records, rejects foreign/stale scopes, never writes',t=>{
  const x=fixture(t);
  assert.match(x.api.harnessArchivistScope().reason,/No runtime was started/);
  assert.throws(()=>x.api.harnessArchivistReport('one','fake'));
  assert.equal(x.hub.worlds.size,0);
  const w=x.world('One');
  const old=w.task('Old queued task'),blocked=w.task('Needs approval','approval'),waiting=w.task('Waiting for work','waiting');
  const failed=w.task('Previously failed','failed'),done=w.task('Recorded complete','done'),cancelled=w.task('Recorded cancelled','cancelled');
  const malformed=w.task('Label later replaced'),unknown=w.task('Unsupported state');
  w.h.run('UPDATE tasks SET created_at=?,updated_at=? WHERE id=?',0,1000,old.id);
  w.h.run('UPDATE tasks SET title=?,updated_at=? WHERE id=?','sk-abcdefghijklmnopqrstuvwxyz0123456789',-12,malformed.id);
  w.h.run('UPDATE tasks SET status=? WHERE id=?','unknown-state',unknown.id);
  w.h.run('UPDATE tasks SET goal=?,result=?,error=? WHERE id=?','private goal','private result','private error',failed.id);
  const ticket=x.api.harnessArchivistScope(),changes=w.h.get('SELECT total_changes() n').n,events=w.h.events.list({limit:1000});
  const report=x.api.harnessArchivistReport(ticket.worldId,ticket.scope);
  assert.deepEqual(report.tasks[0],{id:old.id,projectId:w.project.id,title:old.title,project:w.project.name,status:'queued',lastRecordedUpdate:'1970-01-01T00:00:01.000Z',category:'unfinished-record'});
  assert.equal(report.tasks.find(r=>r.id===blocked.id).status,'approval');
  assert.equal(report.tasks.find(r=>r.id===waiting.id).status,'waiting');
  assert.equal(report.tasks.find(r=>r.id===failed.id).category,'failed-record');
  assert.ok(!report.tasks.some(r=>[done.id,cancelled.id,unknown.id].includes(r.id)));
  assert.deepEqual(report.tasks.find(r=>r.id===malformed.id),{id:malformed.id,projectId:w.project.id,title:'Label unavailable',project:w.project.name,status:'queued',lastRecordedUpdate:null,category:'unfinished-record'});
  assert.deepEqual(report.emptyProjects.map(p=>p.id),[w.empty.id]);
  assert.doesNotMatch(JSON.stringify(report),/private|sk-abcdefghijklmnopqrstuvwxyz/);
  assert.equal(w.h.get('SELECT total_changes() n').n,changes);assert.deepEqual(w.h.events.list({limit:1000}),events);
  x.select('two');const other=x.world('Foreign');const foreign=other.task('Foreign task');
  assert.throws(()=>x.api.harnessArchivistReport(ticket.worldId,ticket.scope),/active world changed/);
  const next=x.api.harnessArchivistScope(),second=x.api.harnessArchivistReport(next.worldId,next.scope);
  assert.deepEqual(second.tasks.map(r=>r.id),[foreign.id]);
  assert.doesNotMatch(JSON.stringify(second),/One actual project|Old queued task/);
  x.hub.close('two');assert.throws(()=>x.api.harnessArchivistReport(next.worldId,next.scope));
  x.world('Reopened');const reopened=x.api.harnessArchivistScope();
  assert.notEqual(reopened.scope,next.scope);assert.throws(()=>x.api.harnessArchivistReport(next.worldId,next.scope));
});
test('limits are real and deterministic, malformed project identities omitted, no completed-state inference',t=>{
  const x=fixture(t),w=x.world('Bounded');
  for(let i=0;i<LIMITS.tasks+2;i++){const row=w.task('Small '+i);w.h.run('UPDATE tasks SET created_at=?,updated_at=? WHERE id=?',0,i,row.id);}
  w.h.run('INSERT INTO projects(id,name,folder,created_at) VALUES(?,?,?,?)','invalid-project','Malformed row','no-real-folder',0);
  const s=x.api.harnessArchivistScope();const r=x.api.harnessArchivistReport(s.worldId,s.scope);
  assert.equal(r.tasks.length,LIMITS.tasks);assert.equal(r.taskLimitReached,true);
  assert.equal(r.tasks[0].title,'Small 0');assert.equal(r.tasks.at(-1).title,'Small 49');
  assert.equal(r.invalidRows,1);assert.ok(!r.emptyProjects.some(p=>p.title==='Malformed row'));
  for(let i=0;i<LIMITS.emptyProjects+2;i++)x.api.harnessProjectCreate({name:'Empty '+i});
  const capped=x.api.harnessArchivistReport(s.worldId,s.scope);
  assert.equal(capped.projectLimitReached,true);assert.ok(capped.emptyProjects.length<=LIMITS.emptyProjects);
});
test('SQL projection rejects NUL-tail and non-text identities before crossing into JavaScript, bounds raw labels',t=>{
  const x=fixture(t),w=x.world('Byte bounds'),seed=w.task('Canonical title');
  const nulTail='\0'+'x'.repeat(65_536);
  const badTaskId='00000000-0000-0000-0000-000000000001'+nulTail;
  const badProjectId='00000000-0000-0000-0000-000000000002'+nulTail;
  const badEmptyId='00000000-0000-0000-0000-000000000003'+nulTail;
  const nonTextId=Buffer.from('00000000-0000-0000-0000-000000000004');
  for(const [id,name,folder] of [[badProjectId,'NUL project','fixture-nul-proj'],[badEmptyId,'NUL empty','fixture-nul-empty'],[nonTextId,'Blob empty','fixture-blob-empty']]){
    w.h.run('INSERT INTO projects(id,name,folder,created_at) VALUES(?,?,?,?)',id,name,folder,0);
  }
  const copyTask=(id,project,title)=>w.h.run(`INSERT INTO tasks(id,project_id,agent_id,title,goal,status,budget,usage,created_at,updated_at)
    SELECT ?,?,agent_id,?,goal,status,budget,usage,0,0 FROM tasks WHERE id=?`,id,project,title,seed.id);
  copyTask(badTaskId,w.project.id,'Malformed task');
  copyTask('00000000-0000-0000-0000-000000000005',badProjectId,'Malformed project link');
  copyTask(Buffer.from('00000000-0000-0000-0000-000000000006'),w.project.id,'Blob task');
  const longTitle=w.task('Long title replaced'),shortNulTitle=w.task('Short title replaced'),unicode=w.task('Unicode replaced');
  const lineBreak=w.task('Line label replaced'),paragraphBreak=w.task('Paragraph label replaced');
  w.h.run('UPDATE tasks SET title=? WHERE id=?','visible-prefix'+nulTail,longTitle.id);
  w.h.run('UPDATE tasks SET title=? WHERE id=?','visible-prefix\0tail',shortNulTitle.id);
  w.h.run('UPDATE tasks SET title=? WHERE id=?','界'.repeat(120),unicode.id);
  w.h.run('UPDATE tasks SET title=? WHERE id=?','one\u2028two',lineBreak.id);
  w.h.run('UPDATE tasks SET title=? WHERE id=?','one\u2029two',paragraphBreak.id);
  const identityLengths=w.h.get('SELECT length(id) characters,length(CAST(id AS BLOB)) bytes FROM tasks WHERE id=?',badTaskId);
  assert.equal(identityLengths.characters,36,'SQLite text length stops at embedded NUL');
  assert.ok(identityLengths.bytes>65_536);
  const raw=[];const originalAll=w.h.all.bind(w.h);
  w.h.all=(sql,...args)=>{const rows=originalAll(sql,...args);if(sql.includes('lastUpdate')||sql.includes('FROM projects p WHERE NOT EXISTS'))raw.push(...rows);return rows;};
  const scope=x.api.harnessArchivistScope(),report=x.api.harnessArchivistReport(scope.worldId,scope.scope);
  assert.ok(raw.length>=9);
  assert.ok(raw.find(r=>r.title==='Malformed task').id===null,'Malformed task ID must be null at the SQL boundary');
  assert.ok(raw.find(r=>r.title==='Malformed project link').projectId===null,'Malformed project ID must be null at the SQL boundary');
  assert.equal(raw.find(r=>r.title==='Blob task').id,null);
  assert.ok(raw.find(r=>r.title==='NUL empty').id===null,'Malformed empty project ID must be null at the SQL boundary');
  assert.equal(raw.find(r=>r.title==='Blob empty').id,null);
  assert.equal(raw.find(r=>r.id===longTitle.id).title,null);
  assert.equal(raw.find(r=>r.id===shortNulTitle.id).title,null);
  assert.equal(raw.find(r=>r.id===unicode.id).title,'界'.repeat(120));
  assert.equal(report.invalidRows,5);
  assert.ok(!report.tasks.some(r=>r.title.startsWith('Malformed')||r.title==='Blob task'));
  assert.ok(!report.emptyProjects.some(r=>/NUL|Blob/.test(r.title)));
  assert.equal(report.tasks.find(r=>r.id===longTitle.id).title,'Label unavailable');
  assert.equal(report.tasks.find(r=>r.id===shortNulTitle.id).title,'Label unavailable');
  assert.equal(report.tasks.find(r=>r.id===unicode.id).title,'界'.repeat(120));
  assert.equal(report.tasks.find(r=>r.id===lineBreak.id).title,'Label unavailable');
  assert.equal(report.tasks.find(r=>r.id===paragraphBreak.id).title,'Label unavailable');
});
test('real Station Curtain Archive route is explicit, filters locally and discards delayed old-world response',async t=>{
  keepGlobals(t,'window','document');
  const x=fixture(t),w=x.world('One');w.task('Old backlog');w.task('Terminal failure','failed');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const calls=[];let update,delay=false,finish;
  const call=async(name,...args)=>{
    calls.push({name,args});
    if(name==='summary')return {worldId:x.current(),worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:true};
    if(name==='harnessState')return {agents:[],tasks:[]}; // Unrelated world refresh is not an Archivist read.
    if(x.api[name]){const result=x.api[name](...args);if(delay&&name==='harnessArchivistReport')return new Promise(resolve=>finish=()=>resolve(result));return result;}
    throw Error('Fixture capability unavailable');
  };
  window.mall={call,scopedCall:async(worldId,...args)=>{assert.equal(worldId,x.current());return call(...args);},onUpdate(fn){update=fn;},onHarness(){}};
  await import('../src/ui/app.mjs?curtain-archivist');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  const until=async fn=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(panel.textContent);};
  (await until(()=>btn('Curtain Archive'))).click();
  assert.ok(!calls.some(x=>x.name.startsWith('harnessArchivist')));
  assert.ok(await until(()=>btn('Choose recorded task')));assert.ok(btn('Open Dream Council'));
  const scan=await until(()=>btn('Review unfinished work'));scan.click();
  await until(()=>panel.textContent.includes('Old backlog'));
  assert.match(panel.textContent,/Recorded failed tasks \(terminal\)/);
  assert.match(panel.textContent,/One no task rows/);
  const filter=panel.querySelector('[aria-label="Filter recorded work"]');
  filter.value='Terminal';filter.dispatchEvent(new window.Event('input'));
  assert.doesNotMatch(panel.textContent,/Old backlog/);assert.match(panel.textContent,/Terminal failure/);
  const distinct=calls.filter(x=>x.name.startsWith('harnessArchivist'));assert.equal(distinct.length,3);
  assert.equal(distinct[1].args[0],'one');assert.equal(typeof distinct[1].args[1],'string');
  const changes=w.h.get('SELECT total_changes() n').n;delay=true;scan.click();await until(()=>finish);
  x.select('two');await update();finish();await new Promise(r=>setTimeout(r,30));
  assert.doesNotMatch(panel.textContent,/Old backlog|Terminal failure|One no task rows/);
  assert.equal(w.h.get('SELECT total_changes() n').n,changes);
  assert.equal(x.hub.worlds.size,1,'read must not open the other world');
});
