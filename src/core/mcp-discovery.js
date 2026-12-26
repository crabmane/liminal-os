'use strict';
// Discover only the bundled protocol handlers' *declared* capabilities. The
// four in-process sessions below have no connected database or read authority.
// There is no tool call, external endpoint, child process, or generic RPC API.
const {types}=require('node:util');
const {session}=require('../../scripts/mcp-receipts');
const {resourceSession,VERSION}=require('./mcp-resource-usage');

const fail=()=>Error('Bundled MCP capability discovery unavailable.');
const modes=Object.freeze([
  {id:'receipt-profile',server:'liminal-receipts',version:'0.3.0',
    tools:[['receipt_list','none'],['receipt_evidence','receipt-id']]},
  {id:'organization-census',server:'liminal-organization-census',version:'0.3.0',
    tools:[['organization_census','none']]},
  {id:'organization-operations',server:'liminal-organization-operations',version:'0.3.0',
    tools:[['organization_operations','none']]},
  {id:'organization-resource-usage',server:'liminal-organization-resource-usage',version:'0.1.0',
    tools:[['organization_resource_usage','none']]},
]);
const unavailable=()=>{throw fail();};
const plain=x=>!!x&&typeof x==='object'&&!types.isProxy(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
function exact(x,keys){
  if(!plain(x)||Reflect.ownKeys(x).length!==keys.length)throw fail();
  for(const k of keys){
    const d=Object.getOwnPropertyDescriptor(x,k);
    if(!d?.enumerable||!Object.hasOwn(d,'value'))throw fail();
  }
  return x;
}
function dense(x,n){
  if(!Array.isArray(x)||types.isProxy(x)||Object.getPrototypeOf(x)!==Array.prototype||
    Object.getOwnPropertyDescriptor(x,'length')?.value!==n||Reflect.ownKeys(x).length!==n+1)throw fail();
  for(let i=0;i<n;i++){
    const d=Object.getOwnPropertyDescriptor(x,String(i));
    if(!d?.enumerable||!Object.hasOwn(d,'value'))throw fail();
  }
  return x;
}
function response(route,id,method,params){
  const value=exact(route({jsonrpc:'2.0',id,method,...(params===undefined?{}:{params})}),['jsonrpc','id','result']);
  if(value.jsonrpc!=='2.0'||value.id!==id)throw fail();
  return value.result;
}
function schema(value,input){
  const hasId=input==='receipt-id';
  exact(value,hasId?['type','properties','required','additionalProperties']:['type','properties','additionalProperties']);
  if(value.type!=='object'||value.additionalProperties!==false)throw fail();
  exact(value.properties,hasId?['id']:[]);
  if(hasId){
    const id=exact(value.properties.id,['type','minimum']);
    if(id.type!=='integer'||id.minimum!==1||dense(value.required,1)[0]!=='id')throw fail();
  }
}
function one(route,mode){
  if(typeof route!=='function'||types.isProxy(route))throw fail();
  const initialized=exact(response(route,1,'initialize',{protocolVersion:VERSION,capabilities:{},
    clientInfo:{name:'liminal-bundled-capability-discovery',version:'0.1.0'}}),['protocolVersion','capabilities','serverInfo']);
  if(initialized.protocolVersion!==VERSION)throw fail();
  exact(exact(initialized.capabilities,['tools']).tools,[]);
  const server=exact(initialized.serverInfo,['name','version']);
  if(server.name!==mode.server||server.version!==mode.version)throw fail();
  if(route({jsonrpc:'2.0',method:'notifications/initialized'})!==null)throw fail();
  const listed=dense(exact(response(route,2,'tools/list'),['tools']).tools,mode.tools.length);
  const tools=mode.tools.map(([name,input],i)=>{
    const tool=exact(listed[i],['name','description','inputSchema']);
    if(tool.name!==name||typeof tool.description!=='string'||tool.description.length<1||tool.description.length>512||
      /[^\x20-\x7e]/.test(tool.description))throw fail();
    schema(tool.inputSchema,input);
    // Do not expose arbitrary text or protocol objects from a descriptor.
    return {name,input};
  });
  return {id:mode.id,server:server.name,version:server.version,tools};
}
// The optional factories are trusted local test seams, never supplied through
// the native action. Real discovery calls the exact production route handlers.
function discoverBundledMcp({receiptSession=session,usageSession=resourceSession}={}){
  try{
    const routes=[()=>receiptSession(null),()=>receiptSession(null,unavailable),
      ()=>receiptSession(null,unavailable,true),()=>usageSession(unavailable)];
    return {format:'liminal-bundled-mcp-discovery/1',protocolVersion:VERSION,transport:'stdio',
      observation:'declared-tools-only',modes:modes.map((mode,i)=>one(routes[i](),mode))};
  }catch{throw fail();}
}
function catalogForWorld(args,currentWorld,discover=discoverBundledMcp){
  if(args.length!==1||typeof args[0]!=='string'||args[0].length<1||args[0].length>128||
    /[\p{Cc}\p{Cf}\p{Cs}]/u.test(args[0])||currentWorld()!==args[0])throw fail();
  const result=discover();
  if(currentWorld()!==args[0])throw fail();
  return {...result,worldId:args[0]};
}
module.exports={discoverBundledMcp,catalogForWorld};
