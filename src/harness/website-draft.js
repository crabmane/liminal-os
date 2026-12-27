'use strict';
// Owner-authored local static draft, not a live website builder or deployment.
const {redact}=require('./tools');
const {THEMES,renderSite}=require('../core/website-template.mjs');
const {roster,projectFor,projectSnapshot,hash,validateProject,writeNewProjectFile}=require('./project-export');
const FILE='website-draft.html';
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const plain=(s,max)=>typeof s==='string'&&s.length>=1&&s.length<=max&&s===s.trim()&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s)&&redact(s)===s;
function preview(h,input){
  if(!keys(input,['projectId','businessName','headline','description','services','cta','theme'])||!plain(input.businessName,100)||!plain(input.headline,140)||!plain(input.description,500)||!plain(input.cta,160)||
    typeof input.theme!=='string'||!Object.hasOwn(THEMES,input.theme)||!Array.isArray(input.services)||input.services.length<1||input.services.length>5||!input.services.every(s=>plain(s,120)))
    throw Error('Enter bounded, nonempty single-line business copy, one to five services and an available theme. Do not enter credentials.');
  const p=projectFor(h,input.projectId);
  const fields={businessName:input.businessName,headline:input.headline,description:input.description,services:[...input.services],cta:input.cta,theme:input.theme};
  const text=renderSite(fields),data=Buffer.from(text,'utf8');
  if(data.length>32768)throw Error('The local website draft exceeds 32 KiB.');
  return {...projectSnapshot(h,p),file:FILE,fields,text,bytes:data.length,sha256:hash(data)};
}
function save(h,held){return writeNewProjectFile(h,held,FILE);}
module.exports={roster,preview,validateProject,save};
