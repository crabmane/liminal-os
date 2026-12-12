'use strict';
const {createHash}=require('node:crypto');
const STEP=/^[a-z][a-z0-9-]{0,35}$/;
const kinds=['check','verify','inspect','review','draft','collect'];
const digest=(x)=>createHash('sha256').update(x).digest('hex');
const exact=(x,fields)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
  Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));

const DEMO={
  name:'Documentation handoff',
  steps:[
    {id:'check-links',kind:'check',after:[]},
    {id:'verify-patch',kind:'verify',after:['check-links']},
    {id:'review-scope',kind:'inspect',after:['check-links']},
    {id:'owner-review',kind:'review',after:['verify-patch','review-scope']},
    {id:'handoff-draft',kind:'draft',after:['owner-review']},
    {id:'outbox',kind:'collect',after:['handoff-draft']},
  ],
};
function normalize(raw){
  if(typeof raw==='string'){
    if(Buffer.byteLength(raw,'utf8')>8192)throw Error('Recipe JSON exceeds 8 KiB.');
    try{raw=JSON.parse(raw);}catch{throw Error('Recipe is not valid JSON.');}
  }
  if(!exact(raw,['name','steps'])||typeof raw.name!=='string'||raw.name.trim().length<1||
      raw.name.length>90||/[\p{Cc}\p{Cf}]/u.test(raw.name)||!Array.isArray(raw.steps)||raw.steps.length<5||raw.steps.length>12)
    throw Error('Use a name and 5–12 supported workflow steps.');
  const byId=new Map();
  for(const step of raw.steps){
    if(!exact(step,['id','kind','after'])||typeof step.id!=='string'||!STEP.test(step.id)||byId.has(step.id)||
       !kinds.includes(step.kind)||!Array.isArray(step.after)||step.after.length>8||new Set(step.after).size!==step.after.length||
       step.after.some(id=>typeof id!=='string'||!STEP.test(id)||id===step.id))throw Error('Invalid step, dependency, or unsupported capability.');
    byId.set(step.id,{id:step.id,kind:step.kind,after:[...step.after]});
  }
  const steps=[...byId.values()];
  if(steps.some(s=>s.after.some(id=>!byId.has(id))))throw Error('Every dependency must name an existing step.');
  const visiting=new Set(), ancestors=new Map(), order=[];
  const visit=(id)=>{
    if(visiting.has(id))throw Error('Dependency cycle; steps must form an acyclic graph.');
    if(ancestors.has(id))return ancestors.get(id);
    visiting.add(id);
    const deps=new Set();
    for(const parent of byId.get(id).after){
      deps.add(parent);for(const upstream of visit(parent))deps.add(upstream);
    }
    visiting.delete(id); ancestors.set(id,deps);order.push(byId.get(id));
    return deps;
  };
  for(const s of steps)visit(s.id);
  const roots=steps.filter(s=>!s.after.length), terminals=steps.filter(s=>!steps.some(t=>t.after.includes(s.id)));
  if(roots.length!==1||roots[0].kind!=='check'||terminals.length!==1||terminals[0].kind!=='collect'||
     ['check','review','collect'].some(k=>steps.filter(s=>s.kind===k).length!==1)||
     !steps.some(s=>s.kind==='verify')||!steps.some(s=>s.kind==='draft'))throw Error('Use one starting check, one owner review, and one terminal collect, with verification and drafting.');
  const has=(s,k)=>[...ancestors.get(s.id)].some(id=>byId.get(id).kind===k);
  for(const s of steps){
    if(s.kind==='review'&&!has(s,'verify'))throw Error('Owner review must depend on verification.');
    if(s.kind==='draft'&&!has(s,'review'))throw Error('Every draft must wait for owner review.');
    if(s.kind==='collect'&&ancestors.get(s.id).size!==steps.length-1)throw Error('Collection must follow every branch.');
  }
  return {name:raw.name.trim(),steps:order};
}
function idNum(x){if(!Number.isSafeInteger(x)||x<1)throw Error('Invalid workflow identifier.');return x;}
function unpack(x){return JSON.parse(x);}

class WorkflowGraphs{
  constructor(mall){
    this.mall=mall;
    this.db=mall.db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS graph_versions(id INTEGER PRIMARY KEY, parent INTEGER REFERENCES graph_versions(id), revision INTEGER NOT NULL,
        definition TEXT NOT NULL, sha TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS graph_runs(id INTEGER PRIMARY KEY, graph INTEGER NOT NULL REFERENCES graph_versions(id), project TEXT NOT NULL REFERENCES projects(id),
        fingerprint TEXT NOT NULL, receipt INTEGER UNIQUE REFERENCES receipts(id), status TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS graph_steps(run_id INTEGER NOT NULL REFERENCES graph_runs(id), step TEXT NOT NULL,
        status TEXT NOT NULL, evidence TEXT, at INTEGER NOT NULL, PRIMARY KEY(run_id,step));
      CREATE TRIGGER IF NOT EXISTS graph_versions_no_update BEFORE UPDATE ON graph_versions
        BEGIN SELECT RAISE(ABORT,'Workflow versions are immutable.'); END;
    `);
  }
  version(id){
    const v=this.db.prepare('SELECT * FROM graph_versions WHERE id=?').get(idNum(id));
    if(!v)throw Error('Graph version not found.');
    if(digest(v.definition)!==v.sha)throw Error('Graph definition failed its fingerprint check.');
    return {...v,definition:normalize(unpack(v.definition))};
  }
  save({definition,previous=null}={}){
    const d=normalize(definition), serialized=JSON.stringify(d);
    const prev=previous===null?null:this.version(previous);
    return this.mall.transaction(()=>{
      if(this.db.prepare('SELECT COUNT(*) AS n FROM graph_versions').get().n>=100)throw Error('This world reached its graph version limit.');
      const id=Number(this.db.prepare('INSERT INTO graph_versions(parent,revision,definition,sha,created) VALUES(?,?,?,?,?)')
        .run(prev?.id??null,(prev?.revision??0)+1,serialized,digest(serialized),this.mall.now()).lastInsertRowid);
      return this.version(id);
    });
  }
  preview(project,id){
    this.mall.project(project);
    const v=this.version(id);
    return {project,version:v.id,sha:v.sha,steps:v.definition.steps,capabilities:['sample.read','receipt.write','review.record','draft.write']};
  }
  list(project){
    this.mall.project(project);
    return {
      template:DEMO,
      versions:this.db.prepare('SELECT id FROM graph_versions ORDER BY id DESC LIMIT 20').all().map(x=>this.version(x.id)),
      runs:this.db.prepare('SELECT id,graph,project,receipt,status,created FROM graph_runs WHERE project=? ORDER BY id DESC LIMIT 20').all(project),
    };
  }
  get(project,run){
    this.mall.project(project);
    const r=this.db.prepare('SELECT * FROM graph_runs WHERE project=? AND id=?').get(project,idNum(run));
    if(!r)throw Error('Run not found in this project.');
    return r;
  }
  states(run){
    return this.db.prepare('SELECT step,status,evidence,at FROM graph_steps WHERE run_id=? ORDER BY rowid').all(run)
      .map(x=>({...x,evidence:x.evidence===null?null:unpack(x.evidence)}));
  }
  replay(project,run){
    const r=this.get(project,run);
    return {...r,definition:this.version(r.graph).definition,steps:this.states(r.id),replay:true};
  }
  artifact(project,{run,step}={}){
    if(typeof step!=='string'||!STEP.test(step))throw Error('Invalid draft step.');
    const stored=this.replay(project,run);
    if(stored.status!=='complete')throw Error('Collect this run before exporting a draft.');
    const found=stored.steps.find(x=>x.step===step&&x.status==='done'&&typeof x.evidence?.markdown==='string');
    if(!found||digest(found.evidence.markdown)!==found.evidence.sha256)throw Error('Draft is missing or its fingerprint did not match.');
    return {markdown:found.evidence.markdown,filename:'workflow-'+stored.id+'-'+step+'.md',sha256:found.evidence.sha256};
  }
  write(run,step,status,evidence){
    this.db.prepare(`INSERT INTO graph_steps(run_id,step,status,evidence,at) VALUES(?,?,?,?,?)
      ON CONFLICT(run_id,step) DO UPDATE SET status=excluded.status,evidence=excluded.evidence,at=excluded.at`)
      .run(run,step,status,JSON.stringify(evidence??null),this.mall.now());
  }
  start(project,{version,sha,approved}={}){
    this.mall.assertApproved(approved);
    const v=this.version(version);
    if(sha!==v.sha)throw Error('Preview and approve the exact workflow revision first.');
    const snapshot=this.mall.snapshot(project);
    return this.mall.transaction(()=>{
      if(this.db.prepare('SELECT COUNT(*) AS n FROM graph_runs WHERE project=?').get(project).n>=80)throw Error('This project reached its graph run limit.');
      const id=Number(this.db.prepare('INSERT INTO graph_runs(graph,project,fingerprint,status,created) VALUES(?,?,?,?,?)')
        .run(v.id,project,snapshot.digest,'running',this.mall.now()).lastInsertRowid);
      this.advance(this.get(project,id),v,snapshot);
      return this.replay(project,id);
    });
  }
  decide(project,{run,step,approved}={}){
    if(typeof step!=='string'||!STEP.test(step)||typeof approved!=='boolean')throw Error('Specify the waiting step and a yes or no decision.');
    if(approved)this.mall.assertApproved(true);
    return this.mall.transaction(()=>{
      const r=this.get(project,run), v=this.version(r.graph);
      const s=this.states(run).find(x=>x.step===step);
      if(r.status!=='waiting'||s?.status!=='waiting'||!v.definition.steps.some(x=>x.id===step&&x.kind==='review'))
        throw Error('This review is no longer pending.');
      let current;
      try{current=this.mall.snapshot(project);}catch{/* Prevent a stale workflow from drafting. */}
      const stale=!current||current.digest!==r.fingerprint;
      this.write(r.id,step,stale?'failed':approved?'done':'denied',{receipt:r.receipt,
        reason:stale?'The approved sample changed before review. Start a fresh run.':approved?'Owner approved the verified evidence.':'Owner declined the draft.'});
      this.advance(r,v,current);
      return this.replay(project,run);
    });
  }
  advance(run,version,snapshot){
    const record=new Map(this.states(run.id).map(s=>[s.step,s]));
    const save=(step,status,evidence)=>{
      this.write(run.id,step,status,evidence);
      record.set(step,{step,status,evidence});
    };
    let receiptId=run.receipt;
    for(const step of version.definition.steps){
      if(record.has(step.id))continue;
      const deps=step.after.map(dep=>record.get(dep));
      if(deps.some(d=>['failed','denied','skipped'].includes(d?.status))){
        save(step.id,'skipped',{reason:'A dependency did not pass.'});continue;
      }
      if(deps.some(d=>d?.status!=='done'))continue;
      if(step.kind==='check'){
        const r=this.mall.saveGraphCheck(run.project,snapshot);
        receiptId=r.id;
        this.db.prepare('UPDATE graph_runs SET receipt=? WHERE id=?').run(r.id,run.id);
        save(step.id,r.status==='review'?'done':'failed',{receipt:r.id,outcome:r.status});
      }else if(step.kind==='review'){
        save(step.id,'waiting',{receipt:receiptId,reason:'Review the verified patch and approve the local draft.'});
      }else{
        const r=this.mall.receipt(receiptId);
        if(step.kind==='inspect'){
          save(step.id,'done',{receipt:r.id,sampleOnly:true,network:false,originalWrites:false});
        }else if(step.kind==='verify'){
          const checks={
            exactMissing:r.before?.filter(x=>!x.exists).length===1,
            allFound:Array.isArray(r.after)&&r.after.length===r.before?.length&&r.after.every(x=>x.exists),
            sameUnchangedLinks:Array.isArray(r.after)&&r.after.length===r.before?.length&&r.before.every((x,i)=>
              x.line===r.after[i].line&&(!x.exists||x.target===r.after[i].target)),
            hasPatch:typeof r.patch==='string'&&r.patch.length>20,
          };
          save(step.id,Object.values(checks).every(Boolean)?'done':'failed',{receipt:r.id,checks});
        }else if(step.kind==='draft'){
          const brief=['# Documentation handoff','','Draft for human review. No changes were applied.','',
            '- Verified receipt #'+r.id,'- Broken documentation links before: '+r.before.filter(x=>!x.exists).length,
            '- Links verified in the proposed copy: '+r.after.length,'- Review approval recorded in workflow #'+run.id,''].join('\n');
          save(step.id,'done',{receipt:r.id,markdown:brief,sha256:digest(brief)});
        }else if(step.kind==='collect'){
          const artifacts=version.definition.steps.filter(s=>s.kind==='draft').map(s=>({step:s.id,sha256:record.get(s.id).evidence.sha256}));
          save(step.id,'done',{receipt:r.id,artifacts});
        }
      }
    }
    const terminal=version.definition.steps.find(s=>s.kind==='collect');
    const status=record.get(terminal.id)?.status==='done'?'complete':record.get(terminal.id)?.status==='skipped'?'blocked':'waiting';
    this.db.prepare('UPDATE graph_runs SET status=? WHERE id=?').run(status,run.id);
    this.mall.audit('workflow.graph.'+status,run.project,receiptId);
  }
}
module.exports={WorkflowGraphs,normalize,DEMO};
