'use strict';
const {types:{isProxy}}=require('node:util');
const {workforceView}=require('./workforce');
const CATEGORY=['unavailable','active','blocked','queued','idle','no-scoped-work','unknown'];
const TASK=['queued','running','approval','waiting','done','failed','cancelled'];
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fail=()=>Error('Private workforce snapshot unavailable.');
function exact(x,keys){
 if(!x||typeof x!=='object'||isProxy(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length)throw fail();
 return Object.fromEntries(keys.map(k=>{const d=Object.getOwnPropertyDescriptor(x,k);if(!d||!Object.hasOwn(d,'value'))throw fail();return [k,d.value];}));
}
function query(x){
 const q=exact(x,['projectId','department','employeeId']);
 const id=v=>typeof v==='string'&&ID.test(v);
 if(!(q.projectId===null||id(q.projectId))||!(q.department==='all'||q.department==='unassigned'||id(q.department))||!(q.employeeId===null||id(q.employeeId)))throw fail();
 return Object.freeze(q);
}
function portable(h,q){
 const r=workforceView(h,q),count=(v,max)=>{if(!Number.isSafeInteger(v)||v<0||v>max)throw fail();return v;};
 const fields=(o,ks,max)=>Object.fromEntries(ks.map(k=>[k,count(o[k],max)]));
 const roster=count(r.entries.length,500),categories=fields(r.categories,CATEGORY,500),tasks=fields(r.totals,TASK,1000000);
 const total=count(Object.values(tasks).reduce((a,b)=>a+b,0),1000000);
 const filters={projectFiltered:q.projectId===null?0:1,departmentFiltered:['all','unassigned'].includes(q.department)?0:1,unassignedOnly:q.department==='unassigned'?1:0,employeeFiltered:q.employeeId===null?0:1};
 if(Object.values(categories).reduce((a,b)=>a+b,0)!==roster||(!roster&&total)||(filters.employeeFiltered&&roster>1)||
 (filters.projectFiltered?(categories.idle!==0||categories.unknown!==0):categories['no-scoped-work']!==0)||
 categories.active>tasks.running||categories.blocked>tasks.approval+tasks.waiting||categories.queued>tasks.queued||
 (tasks.running>0&&categories.active+categories.unavailable===0)||
 (tasks.approval+tasks.waiting>0&&categories.blocked+categories.active+categories.unavailable===0)||
 (tasks.queued>0&&categories.queued+categories.blocked+categories.active+categories.unavailable===0))throw fail();
 const body=JSON.stringify({format:'liminal-workforce-counts/1',edition:'electron',scope:'selected-world-filtered',filters,roster,categories,tasks:{total,...tasks}});
 if(!/^[\x20-\x7e]{1,1024}$/.test(body))throw fail();
 return body;
}
module.exports={portable,query,exact};
