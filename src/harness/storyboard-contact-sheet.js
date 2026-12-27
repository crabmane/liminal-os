'use strict';
// Local print layout using existing approved-for-export storyboard data.
// No raw markup from the source, scripts, network, or footage generation.
const storyboard=require('./storyboard-export');
const {readLocalArtifact}=require('./local-artifact-read');
const {roster,projectFor,projectSnapshot,hash,validateProject,writeNewProjectFile}=require('./project-export');
const FILE='storyboard-contact-sheet.html',SOURCE='storyboard.json';
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function readScenePlan(h,p){
  const source=readLocalArtifact(h,p.id,SOURCE);
  let plan;
  try{
    plan=JSON.parse(source.text);
    if(!keys(plan,['schema','kind','title','durationMs','scenes'])||plan.schema!=='liminal-storyboard/1'||plan.kind!=='owner-authored-planning-draft'||!Array.isArray(plan.scenes)||plan.scenes.length<1||plan.scenes.length>50)throw Error();
    const scenes=plan.scenes.map(s=>{
      if(!keys(s,['number','startMs','endMs','durationMs','shot','action','sound']))throw Error();
      return {durationMs:s.durationMs,shot:s.shot,action:s.action,sound:s.sound};
    });
    // Reuse the source exporter to recompute every timing, normalization and
    // bound. Exact canonical UTF-8 equality rejects duplicates, extra fields,
    // reordered keys, edited timing and unexpected formatting alike.
    if(storyboard.preview(h,{projectId:p.id,title:plan.title,scenes}).text!==source.text)throw Error();
  }catch{throw Error('The storyboard is not a canonical liminal-storyboard/1 planning file. Export a valid storyboard first.');}
  return {source,plan};
}
function render(plan,sourceHash){
  const cards=plan.scenes.map(s=>'<article><header><strong>SHOT '+String(s.number).padStart(2,'0')+'</strong><span>'+s.startMs+'–'+s.endMs+' ms · '+s.durationMs+' ms</span></header><div class="frame"><span>PLANNING FRAME · NO FOOTAGE</span><h2>'+escape(s.shot)+'</h2></div><div class="notes"><h3>Action / dialogue</h3><p>'+escape(s.action)+'</p><h3>Sound note</h3><p>'+escape(s.sound||'Not specified')+'</p></div></article>').join('\n');
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+escape(plan.title)+' · Shot plan</title><style>\n'+
    '*{box-sizing:border-box}body{font:16px system-ui,sans-serif;background:#f0f4f2;color:#203b3a;margin:0;padding:24px;overflow-wrap:anywhere}main{max-width:1100px;margin:auto}.overline,header{font-weight:bold;letter-spacing:.08em;font-size:12px;color:#315f60}h1{margin:.2em 0}.source{font:12px monospace;color:#315f60}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:16px}article{background:#fff;border:1px solid #759291;border-radius:8px;overflow:hidden;break-inside:avoid}header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;padding:12px}.frame{min-height:115px;display:grid;place-content:center;text-align:center;background:#dce7e2;padding:16px;border-block:1px solid #759291}.frame span{font-size:10px;letter-spacing:.08em}.frame h2{margin:.5em 0;font-size:18px}.notes{padding:12px}.notes h3{font-size:12px;text-transform:uppercase;margin:8px 0 4px}.notes p{margin:0 0 12px}footer{margin-top:24px;color:#315f60}@media print{body{background:#fff;padding:0;color:#000}section{display:block}article{margin-bottom:12px}header,.source,footer{color:#000}.frame{background:#eee}}\n'+
    '</style></head><body><main><p class="overline">LIMINAL OS / MEDIA PRODUCTION / OWNER-AUTHORED PLANNING</p><h1>'+escape(plan.title)+'</h1><p>'+plan.scenes.length+' shots · '+plan.durationMs+' ms total · timing supplied by owner</p><p class="source">Source storyboard.json SHA-256: '+sourceHash+'</p><section aria-label="Shot cards">\n'+cards+'\n</section><footer>Planning contact sheet. No images or footage were rendered. No publication or canon approval.</footer></main></body></html>\n';
}
function preview(h,input){
  if(!keys(input,['projectId']))throw Error('Choose a listed project.');
  const p=projectFor(h,input.projectId),project=projectSnapshot(h,p),{source,plan}=readScenePlan(h,p);
  validateProject(h,project);
  const text=render(plan,source.sha256),data=Buffer.from(text,'utf8');
  if(data.length>131072)throw Error('The contact sheet exceeds 128 KiB.');
  return {...project,file:FILE,sourceSha256:source.sha256,sourceBytes:source.bytes,sourceIdentity:source.identity,plan,text,bytes:data.length,sha256:hash(data)};
}
function save(h,held){
  validateProject(h,held);
  let fresh;
  try{fresh=preview(h,{projectId:held.projectId});}catch{throw Error('The storyboard source changed or is unavailable. Preview again.');}
  if(fresh.sourceSha256!==held.sourceSha256||fresh.sourceBytes!==held.sourceBytes||JSON.stringify(fresh.sourceIdentity)!==JSON.stringify(held.sourceIdentity)||fresh.sha256!==held.sha256||fresh.text!==held.text)throw Error('The storyboard source changed. Preview again.');
  return {...writeNewProjectFile(h,held,FILE),sourceSha256:held.sourceSha256,scenes:fresh.plan.scenes.length};
}
module.exports={roster,preview,validateProject,save,readScenePlan};
