'use strict';
// Opt-in stdio server, scoped to ONE profile named at launch. No listeners,
// process spawning, external calls, private notes, source content or model routes.
// The protocol itself, in both of its versions, is src/harness/mcp-wire.js.
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {createSession,serveLines}=require('../src/harness/mcp-wire');
const LIMIT=32768;
const TOOLS=[
  {name:'receipt_list',description:'Read up to 20 receipt IDs and their verification status in this profile.',
    inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'receipt_evidence',description:'Read counts and status from one receipt; no file contents or patch.',
    inputSchema:{type:'object',properties:{id:{type:'integer',minimum:1}},required:['id'],additionalProperties:false}},
];
const wrong={isError:true,text:'These arguments are not allowed for this tool.'};
function session(db){
  const sql='SELECT id,payload FROM receipts';
  const tools={
    receipt_list(args){
      if(Object.keys(args).length)return wrong;
      return {text:JSON.stringify(db.prepare(sql+' ORDER BY id DESC LIMIT 20').all().map(row=>safe(row,false)))};
    },
    receipt_evidence(args){
      if(Object.keys(args).length!==1||!Number.isSafeInteger(args.id)||args.id<1)return wrong;
      const row=db.prepare(sql+' WHERE id=?').get(args.id);
      return row?{text:JSON.stringify(safe(row,true))}:{isError:true,text:'Receipt not found in this profile.'};
    },
  };
  return createSession({info:{name:'liminal-receipts',version:'0.3.0'},tools:()=>TOOLS,call:async(name,args)=>{
    if(!Object.hasOwn(tools,name))throw Object.assign(Error('No such tool'),{code:'unknown'});
    return tools[name](args);
  }});
}
function safe(row,includeCounts){
  const p=JSON.parse(row.payload);
  const status=['review','choice','blocked'].includes(p.status)?p.status:'unknown';
  const mode=['scripted-offline','scheduled-offline','local-ollama','local-model-attempt','workflow-offline','workflow-graph'].includes(p.mode)?p.mode:'unknown';
  return {id:row.id,mode,status,...(includeCounts?{brokenBefore:p.before?.filter(x=>x.exists===false).length??0,
    checkedAfter:p.after?.filter(x=>x.exists===true).length??0,patchAvailable:typeof p.patch==='string'}:{})};
}
function main(profile){
  if(!profile)throw Error('Pass the approved local profile directory.');
  const root=path.resolve(profile),filename=path.join(root,'mall.db');
  if(fs.realpathSync(filename)!==filename||!fs.lstatSync(filename).isFile())throw Error('Expected a real local receipt database.');
  const db=new DatabaseSync(filename,{readOnly:true});
  serveLines(session(db),{input:process.stdin,output:process.stdout,error:process.stderr,max:LIMIT}).then(()=>db.close());
}
if(require.main===module){
  try{main(process.argv[2]);}catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={session};
