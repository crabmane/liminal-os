// Read-only, on-demand view of the bundled in-process protocol inventory.
// No arbitrary server, tool names, arguments, or execution controls.
const EXPECTED=[
  ['receipt-profile','liminal-receipts','0.3.0',[['receipt_list','none'],['receipt_evidence','receipt-id']]],
  ['organization-census','liminal-organization-census','0.3.0',[['organization_census','none']]],
  ['organization-operations','liminal-organization-operations','0.3.0',[['organization_operations','none']]],
  ['organization-resource-usage','liminal-organization-resource-usage','0.1.0',[['organization_resource_usage','none']]],
];
const SCOPES=[
  'One separately approved local receipt profile. Existing receipt evidence check is a separate action.',
  'Explicitly selected organization original world; workforce counts only.',
  'Explicitly selected organization original world; project, task and approval counts only.',
  'Explicitly selected organization original world; recorded usage counts only. Separate native-reviewed test is in Server Room.',
];
const shape=(value,keys)=>value!==null&&typeof value==='object'&&
  [Object.prototype,null].includes(Object.getPrototypeOf(value))&&Reflect.ownKeys(value).length===keys.length&&
  keys.every(key=>{const d=Object.getOwnPropertyDescriptor(value,key);return d?.enumerable&&Object.hasOwn(d,'value');});
const dense=(value,n)=>Array.isArray(value)&&Object.getPrototypeOf(value)===Array.prototype&&
  Object.getOwnPropertyDescriptor(value,'length')?.value===n&&Reflect.ownKeys(value).length===n+1&&
  Array.from({length:n},(_,i)=>{const d=Object.getOwnPropertyDescriptor(value,String(i));return d?.enumerable&&Object.hasOwn(d,'value');}).every(Boolean);
export function validCatalog(value,worldId){
  try{
    return shape(value,['format','protocolVersion','transport','observation','modes','worldId'])&&
      value.format==='liminal-bundled-mcp-discovery/1'&&value.protocolVersion==='2025-11-25'&&value.transport==='stdio'&&
      value.observation==='declared-tools-only'&&value.worldId===worldId&&dense(value.modes,EXPECTED.length)&&
      EXPECTED.every(([id,server,version,tools],i)=>{
        const mode=value.modes[i];
        return shape(mode,['id','server','version','tools'])&&mode.id===id&&mode.server===server&&mode.version===version&&
          dense(mode.tools,tools.length)&&tools.every(([name,input],j)=>{
            const tool=mode.tools[j];return shape(tool,['name','input'])&&tool.name===name&&tool.input===input;
          });
      });
  }catch{return false;}
}
export function connectorCatalogPanel({call,current,worldId,node,button,text}){
  const wrapper=node('section',null,{'aria-label':'Bundled MCP connector capabilities'}),result=node('div');
  const status=node('p','Not inspected. No connector opened.',{role:'status','aria-live':'polite'});
  let busy=false;
  const active=()=>wrapper.isConnected&&current();
  const discover=button('Discover bundled MCP connector capabilities',async()=>{
    if(!active()||busy)return;
    busy=true;discover.disabled=true;result.replaceChildren();status.textContent='Inspecting bundled tool definitions…';
    try{
      const v=await call();
      if(!active())return;
      if(!validCatalog(v,worldId))throw Error('Invalid discovery result');
      // Render only the verified fixed vocabulary and labels; never raw RPC.
      const groups=v.modes.map((mode,i)=>{
        const list=node('ul');
        for(const {name,input} of mode.tools)list.append(node('li',name+' · '+(input==='receipt-id'?'Input: positive integer receipt ID':'Input: none')));
        const card=node('div');card.append(node('h4',mode.server+' · v'+mode.version),text(SCOPES[i],true),list);return card;
      });
      result.replaceChildren(text('Protocol '+v.protocolVersion+' · declared transport '+v.transport+'.',true),...groups);
      status.textContent='Declared capabilities inspected. Connection, permission and storage availability not verified.';
    }catch{if(active()){result.replaceChildren();status.textContent='Bundled discovery unavailable. No connector status inferred.';}}
    finally{if(active()){busy=false;discover.disabled=false;}}
  });
  wrapper.append(node('h3','Bundled MCP connector capabilities'),
    text('Inspect the existing local connector definitions through their protocol discovery methods. No subprocess, database, provider, network, or tool operation is opened or called. Every data access requires its separate existing scope or approval.',true),
    discover,status,result);
  return wrapper;
}
