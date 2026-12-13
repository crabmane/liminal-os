'use strict';

const MAX_TEXT=4000;
const clean=(value,max)=>typeof value==='string' && value.trim() && value.length<=max && !value.includes('\0');
class Workflows{
  constructor(mall){
    this.mall=mall;
    this.db=mall.db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS wf_recipes (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, criterion TEXT NOT NULL,
        version INTEGER NOT NULL, predecessor INTEGER REFERENCES wf_recipes(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS wf_runs (
        id INTEGER PRIMARY KEY, recipe INTEGER NOT NULL REFERENCES wf_recipes(id), project TEXT NOT NULL,
        receipt INTEGER NOT NULL UNIQUE REFERENCES receipts(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS release_drafts (
        id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), receipt INTEGER NOT NULL REFERENCES receipts(id),
        markdown TEXT NOT NULL, flags TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS project_notes (
        id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        text TEXT NOT NULL, at INTEGER NOT NULL
      );
    `);
  }
  list(project){
    this.mall.project(project);
    const recipes=this.db.prepare('SELECT * FROM wf_recipes ORDER BY id DESC LIMIT 30').all();
    const notes=this.db.prepare('SELECT id,text,at FROM project_notes WHERE project=? ORDER BY id DESC LIMIT 30').all(project);
    const runs=this.db.prepare('SELECT * FROM wf_runs WHERE project=? ORDER BY id DESC LIMIT 25').all(project);
    const drafts=this.db.prepare('SELECT id,receipt,at FROM release_drafts WHERE project=? ORDER BY id DESC LIMIT 12').all(project);
    return {recipes,notes,runs,drafts};
  }
  recipe(id) {
    if(!Number.isSafeInteger(id)||id<1) throw Error('Invalid workflow ID.');
    const r=this.db.prepare('SELECT * FROM wf_recipes WHERE id=?').get(id);
    if(!r) throw Error('Workflow not found.');
    return r;
  }
  save({name,criterion,previous=null}={}){
    if(!clean(name,90)||!clean(criterion,250)) throw Error('Enter a short workflow name and review criterion.');
    return this.mall.transaction(()=>{
      if(this.db.prepare('SELECT COUNT(*) n FROM wf_recipes').get().n>=120) throw Error('Workflow version limit reached.');
      const prior=previous===null?null:this.recipe(previous);
      const id=Number(this.db.prepare('INSERT INTO wf_recipes(name,criterion,version,predecessor,at) VALUES(?,?,?,?,?)')
        .run(name.trim(),criterion.trim(),prior?prior.version+1:1,prior?.id??null,this.mall.now()).lastInsertRowid);
      return this.recipe(id);
    });
  }
  note(project,value){
    this.mall.project(project);
    if(!clean(value,MAX_TEXT)) throw Error('A note must be between 1 and 4000 characters.');
    return this.mall.transaction(()=>{
      if(this.db.prepare('SELECT COUNT(*) n FROM project_notes WHERE project=?').get(project).n>=120)throw Error('This project has reached its note limit.');
      return Number(this.db.prepare('INSERT INTO project_notes(project,text,at) VALUES(?,?,?)').run(project,value.trim(),this.mall.now()).lastInsertRowid);
    });
  }
  search(project,query){
    this.mall.project(project);
    if(!clean(query,120))throw Error('Enter a search of 1 to 120 characters.');
    return this.db.prepare('SELECT id,text,at FROM project_notes WHERE project=? AND instr(lower(text),lower(?))>0 ORDER BY id DESC LIMIT 20').all(project,query.trim());
  }
  dryRun(project,id){
    const p=this.mall.project(project), r=this.recipe(id);
    return {project:p.id, label:p.label, recipe:r.id, version:r.version, criterion:r.criterion,
      steps:['Read the disposable sample','Check a proposed in-memory patch','Save a receipt for review'],
      permissions:['sample.read','receipt.write'], model:false, shell:false, network:false};
  }
  execute(project,{id,approved}={}){
    this.mall.assertApproved(approved);
    this.dryRun(project,id);
    return this.mall.runWorkflow(project,id);
  }
  releaseDraft(project,{notes,receiptId,approved}={}){
    this.mall.assertApproved(approved);
    const p=this.mall.project(project), proof=this.mall.receipt(receiptId);
    if(proof.project!==p.id||proof.status!=='review')throw Error('Use a reviewed documentation receipt from this project.');
    if(!clean(notes,MAX_TEXT))throw Error('Paste 1 to 4000 characters of local release notes.');
    const lines=notes.split(/\r?\n/).map((x)=>x.trim()).filter(Boolean);
    if(lines.length>30||lines.some((x)=>x.length>240))throw Error('Use at most 30 notes with 240 characters per line.');
    const flags=[];
    const cleaned=lines.map((l,i)=>{
      if(/\b(?:guarantee|fully|every|all users|zero bugs|production.ready|certified|fastest|[0-9]+%|[0-9]+x faster)\b/i.test(l)||/https?:\/\//i.test(l))flags.push(i+1);
      return l.replace(/^[-*]\s+/,'').replace(/[<>]/g,(v)=>v==='<'?'&lt;':'&gt;');
    });
    const draft=['# Release draft: '+p.label,'','Draft for human review. Only the documentation check below is verified.','','## Verified evidence',
      '- Documentation receipt #'+proof.id+' is ready for review.','', '## Supplied release notes (not independently verified)',
      ...cleaned.map((l,i)=>'- '+(flags.includes(i+1)?'[VERIFY CLAIM] ':'')+l),''].join('\n');
    return this.mall.transaction(()=>{
      if(this.db.prepare('SELECT COUNT(*) n FROM release_drafts WHERE project=?').get(project).n>=60)throw Error('This project has reached its draft limit.');
      const id=Number(this.db.prepare('INSERT INTO release_drafts(project,receipt,markdown,flags,at) VALUES(?,?,?,?,?)')
        .run(project,proof.id,draft,JSON.stringify(flags),this.mall.now()).lastInsertRowid);
      this.mall.audit('studio.release_draft',project,proof.id);
      return this.releaseRead(project,id);
    });
  }
  releaseRead(project,id){
    this.mall.project(project);
    if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid release draft.');
    const r=this.db.prepare('SELECT id,receipt,markdown,flags,at FROM release_drafts WHERE project=? AND id=?').get(project,id);
    if(!r)throw Error('Release draft not found in this project.');
    return {...r,flags:JSON.parse(r.flags)};
  }
  replay(project,id){
    this.mall.project(project);
    if(!Number.isSafeInteger(id)||id<1) throw Error('Invalid workflow run.');
    const r=this.db.prepare('SELECT * FROM wf_runs WHERE project=? AND id=?').get(project,id);
    if(!r)throw Error('Run not found in this project.');
    return {replay:true,run:r,recipe:this.recipe(r.recipe),receipt:this.mall.receipt(r.receipt)};
  }
}
module.exports={ Workflows };
