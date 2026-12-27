'use strict';
// Offline owner-supplied plain-text snapshot, under the existing owner-only
// workspace-reviewed exclusion family. No URL is opened or fetched.
const {types:{isProxy}}=require('node:util');
const workspace=require('./workspace-memory');
const PREFIX=workspace.PREFIX+'/webpage',REF=PREFIX+'/1/project/';
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const jwt=/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
const fail=()=>Error('Choose an exact bounded private webpage text snapshot and source URL.');
const reserved=v=>typeof v==='string'&&v.trimStart().toLowerCase().startsWith(PREFIX);
function urlValid(value){
 if(typeof value!=='string'||value.length>220||!/^https?:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?\/[A-Za-z0-9._~/-]*$/.test(value)||!workspace.safeText(value)||/(password|passwd|secret|token|credential|authorization|api[-_]?key|(?:^|[./_-])(?:auth|session|cookie|key|jwt)(?:[./_-]|$))/i.test(value)||jwt.test(value))return false;
 try{const u=new URL(value);return u.href===value&&['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!u.search&&!u.hash;}catch{return false;}
}
const titleValid=t=>typeof t==='string'&&!!t&&t.length<=120&&t.replace(/\s+/g,' ').trim()===t&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(t)&&workspace.safeText(t)&&!jwt.test(t);
const bodyValid=b=>typeof b==='string'&&!!b&&b.length<=8000&&Buffer.byteLength(b,'utf8')<=32000&&b.trim()===b&&!b.includes('\r')&&workspace.safeText(b)&&!jwt.test(b);
function makeRef(projectId,bodySha256,url){return typeof projectId==='string'&&ID.test(projectId)&&typeof bodySha256==='string'&&DIGEST.test(bodySha256)&&urlValid(url)?REF+projectId+'/'+bodySha256+'/'+url:null;}
function parseRef(value){
 if(typeof value!=='string'||value.length>400||!value.startsWith(REF))return null;
 const [projectId,bodySha256,...parts]=value.slice(REF.length).split('/'),url=parts.join('/');
 return makeRef(projectId,bodySha256,url)===value?{projectId,bodySha256,url}:null;
}
function record(row){
 const info=parseRef(row.source_ref);
 return info&&row.source==='document'&&row.scope==='project'&&row.owner_id===info.projectId&&row.agent_id==null&&row.task_id==null?info:null;
}
function prepare(input){
 if(!input||typeof input!=='object'||isProxy(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw fail();
 const keys=['projectId','title','url','body'],d=Object.getOwnPropertyDescriptors(input);
 if(Reflect.ownKeys(d).length!==keys.length||keys.some(k=>!Object.hasOwn(d,k)||!d[k].enumerable||!Object.hasOwn(d[k],'value')))throw fail();
 const {projectId,title,url,body}=Object.fromEntries(keys.map(k=>[k,d[k].value]));
 if(!titleValid(title)||!bodyValid(body))throw fail();
 const bodySha256=workspace.sha(body),sourceRef=makeRef(projectId,bodySha256,url);
 if(!sourceRef)throw fail();
 return Object.freeze({projectId,title,url,body,bytes:Buffer.byteLength(body,'utf8'),bodySha256,sourceRef});
}
module.exports={reserved,parseRef,record,prepare,titleValid,bodyValid,urlValid,sha:workspace.sha};
