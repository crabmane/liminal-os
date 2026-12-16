'use strict';
const { randomUUID }=require('node:crypto');
const { DatabaseSync }=require('node:sqlite');
const { ftsQuery }=require('../harness/memory');
const VERSION=1;
const PROGRAMS=Object.freeze({
  memory:{title:'Memory retrieval',artifact:'Archive search preset'},
  automation:{title:'Automation recovery',artifact:'Review-gated workflow recipe'},
  transit:{title:'Transit layout',artifact:'Botanical ⇄ Hypernet walking shortcut (simulation)'},
  crew:{title:'Crew review',artifact:'Reviewer pairing checklist'},
});
const SOURCES=[
 ['directory','brass directory maps mall fountain','brass directory'],
 ['plant','violet orchid garden lamp','violet orchid'],
 ['elevator','freight elevator safety schedule','freight elevator'],
 ['marker','garden fountain afterhours switch','garden fountain'],
 ['poster','midnight cinema poster train','midnight cinema'],
 ['manual','elevator brass lock inspection','brass lock'],
 ['dome','planetarium skylight shutter wiring','planetarium skylight'],
 ['tickets','transit punched ticket silver','punched ticket'],
 ['transfer','glass shuttle transfer hours','glass shuttle'],
 ['bridge','service bridge west platform','service bridge'],
];
// Ten fixed questions and attributable public synthetic evidence, independent of the real archive.
function memory(){
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('CREATE VIRTUAL TABLE sources USING fts5(id UNINDEXED, body)');
    for(const [id,body] of SOURCES)db.prepare('INSERT INTO sources VALUES(?,?)').run(id,body);
    const query=db.prepare('SELECT id FROM sources WHERE sources MATCH ? ORDER BY bm25(sources),id LIMIT ?');
    const first=[], wide=[];
    for(const [expected,source,q] of SOURCES){
      const byLimit=(limit)=>{const start=performance.now(),hits=query.all(ftsQuery(q),limit).map(r=>r.id);return {case:q, expected,source,hits,ok:hits.includes(expected),ms:performance.now()-start};};
      first.push(byLimit(1));wide.push(byLimit(3));
    }
    return compare('Top result','Top three results',first,wide);
  }finally{db.close();}
}
// This is a sandboxed idempotency drill, not a real workflow or an external write.
function automation(){
  function exercise(gated){
    const db=new DatabaseSync(':memory:');
    try{
      db.exec('CREATE TABLE effects(id TEXT NOT NULL UNIQUE)');
      const put=db.prepare(gated?'INSERT OR IGNORE INTO effects VALUES(?)':'INSERT INTO effects VALUES(?)');
      const run=(id,approved,interrupted)=>{
        if(!id)return 'Invalid input: no effect';
        if(gated&&!approved)return 'Held for review';
        try{put.run(gated?id:id+':'+db.prepare('SELECT COUNT(*) AS n FROM effects').get().n);}
        catch{return 'Write rejected';}
        return interrupted?'Interrupted after effect':'Complete';
      };
      const steps=[
        ['Valid input',run('a',true,false),true],
        ['Missing input',run('',true,false),true],
        ['Unapproved input',run('b',false,false),gated],
        ['Interrupted after simulated effect',run('c',true,true),true],
        ['Retry same fixture',run('c',true,false),true],
        ['Duplicate approval',run('a',true,false),true],
      ];
      const n=db.prepare('SELECT COUNT(*) AS n FROM effects').get().n;
      return [...steps.map(([label,out,ok])=>({case:label,hits:[out],ok})),{case:'Unique effects',hits:[String(n)+' writes total; expected 2'],ok:n===2}];
    }finally{db.close();}
  }
  return compare('Naive retry','Reviewed + idempotent retry',exercise(false),exercise(true));
}
// Synthetic distances in tile units on the same shift fixture for both layouts.
function transit(){
  const pairs=[['residential','nexus',5],['botanical','nexus',6],['hypernet','nexus',5],['residential','botanical',4]];
  const trips=[['residential','hypernet'],['botanical','hypernet'],['botanical','hypernet'],['hypernet','residential'],['botanical','nexus'],['hypernet','botanical']];
  function measure(edges){
    const used={};
    const rows=trips.map(([from,to])=>{
      const queue=[[0,[from]]],seen=new Set();
      while(queue.length){
        queue.sort((a,b)=>a[0]-b[0]);const [cost,path]=queue.shift();const u=path.at(-1);
        if(seen.has(u))continue;
        seen.add(u);
        if(u===to){
          for(const p of path.slice(1,-1))used[p]=(used[p]??0)+1;
          return {case:from+' to '+to,hits:[path.join(' → '),cost+' tiles'],distance:cost,ok:true};
        }
        for(const [a,b,d] of edges)if(a===u||b===u)queue.push([cost+d,[...path,a===u?b:a]]);
      }
      throw Error('Unreachable research fixture.');
    });
    rows.push({case:'Shift totals',hits:[rows.reduce((n,r)=>n+r.distance,0)+' walking tiles','Peak intermediate footfall: '+Math.max(0,...Object.values(used))],ok:true});
    return rows;
  }
  return compare('Original concourse','Garden shortcut',measure(pairs),measure([...pairs,['botanical','hypernet',3]]));
}
function crew(){
  const fixtures=[
    {id:'link',source:'README contains a link to a removed guide',kind:'links'},
    {id:'heading',source:'The guide skips an outline level',kind:'structure'},
    {id:'owner',source:'A change has no designated reviewer',kind:'ownership'},
    {id:'stale',source:'A cross-reference points to a renamed file',kind:'links'},
    {id:'toc',source:'The index and outline disagree',kind:'structure'},
  ];
  const review=(kinds)=>fixtures.map(r=>({case:r.id,expected:r.kind,source:r.source,hits:kinds.filter(x=>x===r.kind),ok:kinds.includes(r.kind)}));
  const a=review(['links']), b=review(['links','structure','ownership']);
  const result=compare('One reviewer: links','Pair: links + structure + ownership',a,b);
  result.cases.push({label:'Review effort (scripted)', baseline:['5 criterion checks',a.filter(r=>!r.ok).length+' issues missed'],
    variant:['15 criterion checks across two roles',b.filter(r=>!r.ok).length+' issues missed']});
  return result;
}
const experiments={memory,automation,transit,crew};
const compare=(baseline,variant,a,b)=>({
  baseline,variant, baselinePassed:a.filter(r=>r.ok).length,variantPassed:b.filter(r=>r.ok).length,
  cases:a.map((r,i)=>({label:r.case,source:r.source??null,expected:r.expected??null,baseline:r.hits,variant:b[i].hits,
    baselineOk:r.ok,variantOk:b[i].ok,baselineMs:r.ms??null,variantMs:b[i].ms??null})),
});
class ColonyResearch {
  constructor(db){
    this.db=db;
    db.exec(`CREATE TABLE IF NOT EXISTS colony_research (
      program TEXT PRIMARY KEY, report TEXT, kept TEXT, version INTEGER NOT NULL CHECK (version=1))`);
  }
  overview(){
    const rows=this.db.prepare('SELECT program,report,kept FROM colony_research WHERE version=?').all(VERSION);
    return Object.entries(PROGRAMS).map(([id,p])=>{
      const r=rows.find(x=>x.program===id);
      return {...p,id,report:r?.report?JSON.parse(r.report):null,kept:r?.kept?JSON.parse(r.kept):null};
    });
  }
  change({id,action,reportId}={}){
    if(typeof id!=='string'||!Object.hasOwn(PROGRAMS,id))throw Error('Choose a research program.');
    const existing=this.overview().find(r=>r.id===id);
    if(action==='run'){
      const report={id:randomUUID(),version:VERSION,...experiments[id]()};
      this.db.prepare(`INSERT INTO colony_research(program,report,version) VALUES(?,?,?)
      ON CONFLICT(program) DO UPDATE SET report=excluded.report`).run(id,JSON.stringify(report),VERSION);
    }else if(action==='adopt'||action==='discard'||action==='rollback'){
      const exact=action==='rollback'?existing.kept:existing.report;
      if(!exact||exact.id!==reportId)throw Error('The research result changed. Open the current result first.');
      if(action==='rollback')this.db.prepare('UPDATE colony_research SET kept=NULL WHERE program=?').run(id);
      else if(action==='discard')this.db.prepare('UPDATE colony_research SET report=NULL WHERE program=?').run(id);
      else this.db.prepare('UPDATE colony_research SET kept=report WHERE program=?').run(id);
    }else throw Error('Choose a research action.');
    return this.overview();
  }
}
module.exports={ColonyResearch};
