'use strict';
// Owner-reviewed local document provenance. These memories are for explicit
// owner Archive reads only; they confer no agent recall/provider authority.
const {createHash}=require('node:crypto');
const {redact}=require('./tools');
const PREFIX='workspace-reviewed',REF=PREFIX+'/1/project/';
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex');
const reserved=ref=>typeof ref==='string'&&ref.trimStart().toLowerCase().startsWith(PREFIX);
const validName=n=>/^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$/.test(n)&&!/[ .]$/.test(n)&&
 !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(n)&&
 !/(secret|credential|password|passwd|token|private|auth|key|env|config|backup|wallet|cookie|session|node_modules|cache|vendor|dist|build)/i.test(n);
function validPath(path){return typeof path==='string'&&path.length<=161&&path.split('/').length<=2&&path.split('/').every(validName)&&/[.](md|txt)$/i.test(path);}
function ref(projectId,path,sourceSha256,bodySha256){
 if(typeof projectId!=='string'||!ID.test(projectId)||!validPath(path)||typeof sourceSha256!=='string'||!DIGEST.test(sourceSha256)||typeof bodySha256!=='string'||!DIGEST.test(bodySha256))return null;
 return REF+projectId+'/'+sourceSha256+'/'+bodySha256+'/'+path;
}
function parseRef(value){
 if(typeof value!=='string'||!value.startsWith(REF)||value.length>400)return null;
 const [projectId,sourceSha256,bodySha256,...parts]=value.slice(REF.length).split('/'),path=parts.join('/');
 return ref(projectId,path,sourceSha256,bodySha256)===value?{projectId,path,sourceSha256,bodySha256}:null;
}
function record(r){
 const info=parseRef(r.source_ref);
 return info&&r.source==='document'&&r.scope==='project'&&r.owner_id===info.projectId&&r.agent_id==null&&r.task_id==null?info:null;
}
function safeText(text){
 return typeof text==='string'&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)&&!/\r(?!\n)/.test(text)&&redact(text)===text&&
 !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)&&!/(?:password|passwd|secret|token|api[_ -]?key|credential|authorization)\s*[:=]\s*[^\s]/i.test(text);
}
function prepare(result){
 if(!result||!validPath(result.path)||!safeText(result.text)||typeof result.sourceSha256!=='string'||sha(result.text)!==result.sourceSha256||
   Buffer.byteLength(result.text)!==result.bytes||result.bytes>32768)return null;
 const body=result.text.replace(/\r\n/g,'\n').trim();
 if(!body||body.length>8000)return null;
 const title=('Workspace file: '+result.path.split('/').at(-1)).replace(/\s+/g,' ').trim();
 const bodySha256=sha(body),sourceRef=ref(result.projectId,result.path,result.sourceSha256,bodySha256);
 return sourceRef?Object.freeze({projectId:result.projectId,path:result.path,bytes:result.bytes,title,body,sourceSha256:result.sourceSha256,bodySha256,sourceRef}):null;
}
module.exports={PREFIX,reserved,parseRef,record,prepare,sha,safeText};
