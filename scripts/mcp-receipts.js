'use strict';
// Opt-in stdio server. The receipt mode is scoped to one approved profile;
// separate explicit census and operations modes expose only their respective counts
// from one selected original world. An existing census grant does not add operations.
// No listeners, process spawning, external calls, private notes, source content or model routes.
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const VERSION='2025-11-25', LIMIT=32768;
const TOOLS=[
  {name:'receipt_list',description:'Read up to 20 receipt IDs and their verification status in this profile.',
    inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'receipt_evidence',description:'Read counts and status from one receipt; no file contents or patch.',
    inputSchema:{type:'object',properties:{id:{type:'integer',minimum:1}},required:['id'],additionalProperties:false}},
];
const CENSUS_TOOL={name:'organization_census',description:'Read current workforce counts in the explicitly selected organization original world. No identities, task results, or private content.',
  inputSchema:{type:'object',properties:{},additionalProperties:false}};
const OPERATIONS_TOOL={name:'organization_operations',description:'Read only aggregate project, task and approval state counts in the explicitly selected organization original world. No identities, titles, private content or authority.',
  inputSchema:{type:'object',properties:{},additionalProperties:false}};
function session(db,census=null,operations=false){
  const scopedTool=operations?OPERATIONS_TOOL:CENSUS_TOOL;
  let initialized=false,ready=false;
  return (request)=>{
    const id=request?.id;
    const fail=(code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
    const ok=(result)=>({jsonrpc:'2.0',id,result});
    if(!request||request.jsonrpc!=='2.0'||typeof request.method!=='string'||(id!==undefined&&!['number','string'].includes(typeof id)))return fail(-32600,'Invalid JSON-RPC request');
    if(id===undefined){
      if(initialized&&request.method==='notifications/initialized')ready=true;
      return null;
    }
    if(request.method==='initialize'){
      if(initialized || typeof request.params?.protocolVersion!=='string')return fail(-32602,'Expected a new initialize request');
      initialized=true;
      return ok({protocolVersion:VERSION,capabilities:{tools:{}},serverInfo:{name:census?(operations?'liminal-organization-operations':'liminal-organization-census'):'liminal-receipts',version:'0.3.0'}});
    }
    if(request.method==='ping')return ok({});
    if(!ready)return fail(-32002,'Initialize the session first');
    if(request.method==='tools/list')return ok({tools:census?[scopedTool]:TOOLS});
    if(request.method!=='tools/call')return fail(-32601,'Unknown method');
    const {name,arguments:args={}}=request.params??{};
    if(!args||typeof args!=='object'||Array.isArray(args))return fail(-32602,'Invalid tool arguments');
    if(census){
      if(name!==scopedTool.name || Object.keys(args).length!==0)return fail(-32602,'Tool or arguments not allowed');
      try{return ok({content:[{type:'text',text:JSON.stringify(census())}]});}
      catch{return fail(-32603,operations?'Selected organization operations are unavailable; reopen an explicitly approved scope.':'Selected organization census is unavailable; reopen an explicitly approved scope.');}
    }
    try{
      const sql='SELECT id,payload FROM receipts';
      let data;
      if(name==='receipt_list'&&Object.keys(args).length===0){
        data=db.prepare(sql+' ORDER BY id DESC LIMIT 20').all().map(row=>safe(row,false));
      }else if(name==='receipt_evidence'&&Object.keys(args).length===1&&Number.isSafeInteger(args.id)&&args.id>0){
        const row=db.prepare(sql+' WHERE id=?').get(args.id);
        if(!row)return ok({isError:true,content:[{type:'text',text:'Receipt not found in this profile.'}]});
        data=safe(row,true);
      }else return fail(-32602,'Tool or arguments not allowed');
      return ok({content:[{type:'text',text:JSON.stringify(data)}]});
    }catch{return fail(-32603,'Receipt store could not be read');}
  };
}
function safe(row,includeCounts){
  const p=JSON.parse(row.payload);
  const status=['review','choice','blocked'].includes(p.status)?p.status:'unknown';
  const mode=['scripted-offline','scheduled-offline','local-ollama','local-model-attempt','workflow-offline','workflow-graph'].includes(p.mode)?p.mode:'unknown';
  return {id:row.id,mode,status,...(includeCounts?{brokenBefore:p.before?.filter(x=>x.exists===false).length??0,
    checkedAfter:p.after?.filter(x=>x.exists===true).length??0,patchAvailable:typeof p.patch==='string'}:{})};
}
function main(args){
  let db,route;
  if(args[0]==='--organization-resource-usage'){
    if(args.length!==3)throw Error('Pass the approved absolute installation profile and selected organization ID.');
    const {organizationResourceUsage}=require('../src/core/organization-census');
    return require('../src/core/mcp-resource-usage').serveResourceUsage(organizationResourceUsage(args[1],args[2]));
  }
  if(args[0]==='--organization-census'||args[0]==='--organization-operations'){
    if(args.length!==3)throw Error('Pass the approved absolute installation profile and selected organization ID.');
    const {organizationCensus,organizationOperations}=require('../src/core/organization-census');
    const operations=args[0]==='--organization-operations';
    route=session(null,(operations?organizationOperations:organizationCensus)(args[1],args[2]),operations);
  }else{
    const [profile]=args;
    if(args.length!==1||!profile)throw Error('Pass the approved local profile directory.');
    const root=path.resolve(profile),filename=path.join(root,'mall.db');
    if(fs.realpathSync(filename)!==filename||!fs.lstatSync(filename).isFile())throw Error('Expected a real local receipt database.');
    db=new DatabaseSync(filename,{readOnly:true});
    route=session(db);
  }
  let pending='',discard=false;
  process.stdin.setEncoding('utf8');
  process.stdin.on('data',chunk=>{
    for(const part of chunk.match(/[^\n]*\n|[^\n]+/g)??[]){
      if(!discard){
        if(pending.length+part.length>LIMIT){pending='';discard=true;}
        else pending+=part;
      }
      if(!part.endsWith('\n'))continue;
      if(discard){
        process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Message exceeds limit'}})+'\n');
      }else{
        let parsed;
        try{parsed=JSON.parse(pending);}catch{}
        const result=parsed===undefined?{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON'}}:route(parsed);
        if(result)process.stdout.write(JSON.stringify(result)+'\n');
      }
      pending='';discard=false;
    }
  });
  process.stdin.once('end',()=>db?.close());
}
if(require.main===module){
  try{main(process.argv.slice(2));}catch{console.error('Local MCP scope is unavailable. Check the explicitly approved existing profile and selection.');process.exitCode=1;}
}
module.exports={session};
