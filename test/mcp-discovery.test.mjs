import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';
import {validCatalog} from '../src/ui/mcp-discovery-panel.mjs';
const require=createRequire(import.meta.url);
const {discoverBundledMcp,catalogForWorld}=require('../src/core/mcp-discovery');
const {session}=require('../scripts/mcp-receipts');
const {resourceSession}=require('../src/core/mcp-resource-usage');
const {HarnessHub}=require('../src/harness/desktop');
const {tempDir}=require('./tempdir');

const expectedNames=['receipt_list','receipt_evidence','organization_census','organization_operations','organization_resource_usage'];
test('actual bundled protocol sessions initialize, acknowledge and list exactly the five declared tools; no tool or data operation',()=>{
  const requests=[];
  function observe(route){
    return req=>{
      requests.push(req.method);
      assert.ok(['initialize','notifications/initialized','tools/list'].includes(req.method));
      return route(req);
    };
  }
  const value=discoverBundledMcp({
    receiptSession:(db,...args)=>{
      assert.equal(db,null,'there is no connected DB');
      if(args.length)assert.equal(typeof args[0],'function');
      return observe(session(db,...args));
    },
    usageSession:read=>observe(resourceSession(read))
  });
  assert.deepEqual(requests,Array(4).fill(['initialize','notifications/initialized','tools/list']).flat());
  assert.deepEqual(value.modes.flatMap(m=>m.tools.map(t=>t.name)),expectedNames);
  assert.deepEqual(value.modes.flatMap(m=>m.tools.map(t=>t.input)),['none','receipt-id','none','none','none']);
  assert.equal(value.observation,'declared-tools-only');
  assert.ok(validCatalog({...value,worldId:'world'},'world'));
  assert.deepEqual(discoverBundledMcp(),value);
});
test('malformed protocol response, unsafe descriptors or any unexpected tool/schema refuse the whole catalogue',()=>{
  let traps=0;
  const trap=()=>{traps++;throw Error('trap');};
  const modify=alter=>discoverBundledMcp({receiptSession:(...args)=>{
    const route=session(...args);
    return req=>{
      const raw=route(req);
      return alter(req,structuredClone(raw));
    };
  }});
  const list=(r,fn)=>r.method==='tools/list'?fn:null;
  for(const alter of [
    (q,r)=>q.method==='initialize'?{...r,id:2}:r,
    (q,r)=>q.method==='initialize'?{...r,result:{...r.result,protocolVersion:'wrong'}}:r,
    (q,r)=>q.method==='initialize'?{...r,result:{...r.result,capabilities:{tools:{execute:true}}}}:r,
    (q,r)=>q.method==='initialize'?new Proxy(r,{ownKeys:trap,getPrototypeOf:trap,get:trap}):r,
    (q,r)=>q.method==='initialize'?Object.defineProperty(r,'result',{get:trap,enumerable:true}):r,
    (q,r)=>q.method==='notifications/initialized'?{}:r,
    (q,r)=>list(q,true)?{...r,result:{tools:Array(500).fill(r.result.tools[0])}}:r,
    (q,r)=>list(q,true)?{...r,result:{tools:Array(2)}}:r,
    (q,r)=>list(q,true)?{...r,result:{tools:[r.result.tools[0],r.result.tools[0]]}}:r,
    (q,r)=>{if(list(q,true))r.result.tools[0].name='PRIVATE_UNKNOWN';return r;},
    (q,r)=>{if(list(q,true))r.result.tools[0].description='x'.repeat(513);return r;},
    (q,r)=>{if(list(q,true))r.result.tools[0].inputSchema.additionalProperties=true;return r;},
    (q,r)=>{if(list(q,true))r.result.tools[1].inputSchema.properties.id.minimum=0;return r;},
    (q,r)=>{if(list(q,true))r.result.tools[1].inputSchema.required=['foreign'];return r;},
    (q,r)=>{if(list(q,true))r.result.tools[0].inputSchema.properties={path:{type:'string'}};return r;},
    (q,r)=>{if(list(q,true))Object.defineProperty(r.result.tools[0],'inputSchema',{get:trap,enumerable:true});return r;},
    (q,r)=>{if(list(q,true))r.result.tools.extra='PRIVATE_EXTRA';return r;},
  ])assert.throws(()=>modify(alter),/Bundled MCP capability discovery unavailable/);
  assert.equal(traps,0,'native proxy/accessor traps never invoked');
  // Even benign-looking description prose is intentionally not projected.
  const safe=modify((q,r)=>{if(list(q,true))r.result.tools.forEach(t=>t.description='PRIVATE_UNPROJECTED');return r;});
  assert.doesNotMatch(JSON.stringify(safe),/PRIVATE_UNPROJECTED/);
  assert.deepEqual(safe,discoverBundledMcp());
});
test('native exact caller world and scope must match before and after discovery; no arguments or generic endpoint accepted',async()=>{
  let active='w',calls=0;
  const discover=()=>{calls++;return discoverBundledMcp();};
  for(const args of [[],['w','https://invalid'],['foreign'],[{}],[null],['w\n']])
    assert.throws(()=>catalogForWorld(args,()=>active,discover),/unavailable/);
  assert.equal(calls,0);
  assert.equal(catalogForWorld(['w'],()=>active,discover).worldId,'w');
  assert.equal(calls,1);
  assert.throws(()=>catalogForWorld(['w'],()=>active,()=>{active='next';return discover();}),/unavailable/);
  // Exercise the actual main IPC gate and actual native action closure.
  const main=fs.readFileSync(new URL('../src/desktop/main.js',import.meta.url),'utf8');
  const line=main.match(/^  mcpConnectorCatalog:([^\n]+),$/m)[1],worlds={activeId:'w'};
  const api={mcpConnectorCatalog:vm.runInNewContext(line,{catalogForWorld,worlds})};
  const start=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),end=main.indexOf('\n  });',start);
  let handler;const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};
  vm.runInNewContext(main.slice(start,end+6),{api,win,worlds,ipcMain:{handle:(_ch,fn)=>handler=fn}});
  assert.deepEqual((await handler(event,'mcpConnectorCatalog',['w'],'w')).value.modes.flatMap(m=>m.tools.map(t=>t.name)),expectedNames);
  assert.match((await handler(event,'mcpConnectorCatalog',['w'],'foreign')).error,/active world changed/);
  assert.match((await handler(event,'mcpConnectorCatalog',[],'w')).error,/unavailable/);
  assert.match((await handler({...event,senderFrame:{}},'mcpConnectorCatalog',['w'],'w')).error,/Invalid sender/);
});
test('actual Automation Plant discovers only on click, even without agents; malformed and stale views never show late catalogue',async t=>{
  keepGlobals(t,'window','document');
  const root=tempDir('liminal-mcp-catalog-'),second=tempDir('liminal-mcp-catalog-foreign-');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});window.Element.prototype.focus=function(){};
  const $=id=>document.getElementById(id),panel=$('panel'),dialog=$('finder-dialog');
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  let active={id:'w',root,paused:true},update,hold=false,release,alter=null;
  const hub=new HarnessHub({send:()=>{}});
  t.after(()=>hub.closeAll());
  const h=hub.open(active.id,active.root,{paused:true}).harness;
  const api=hub.actions(()=>active);
  const calls=[];
  const call=async(name,...args)=>{
    calls.push([name,...args]);
    if(name==='summary')return {worldId:active.id,worldLabel:'Mall',projects:[],receipts:[],jobs:[],events:[],paused:active.paused};
    if(name==='displayGet')return {prefs:{},gpu:{drawing:true}};
    if(name==='cinematicGet')return {opening:false,closing:false,tutorial:false,shortened:false};
    if(name==='pause'){active.paused=args[0];if(active.paused)hub.stopAll();else hub.resume(active.id);return true;}
    if(name==='mcpConnectorCatalog'){
      const value=catalogForWorld(args,()=>active.id);
      if(hold)return new Promise(resolve=>release=()=>resolve(value));
      return alter?alter(value):value;
    }
    if(api[name])return api[name](...args);
    throw Error('Unexpected '+name);
  };
  window.mall={call,scopedCall:(id,...v)=>{assert.equal(id,active.id);return call(...v);},onUpdate:fn=>{update=fn;},onHarness:()=>{}};
  await import('../src/ui/app.mjs?mcp-discovery');
  const wait=async(fn,why)=>{for(let i=0;i<400;i++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(why);};
  const buttons=(label,here=panel)=>[...here.querySelectorAll('button')].find(x=>x.textContent===label);
  const findSection=()=>panel.querySelector('[aria-label="Bundled MCP connector capabilities"]');
  const count=()=>calls.filter(c=>c[0]==='mcpConnectorCatalog').length;
  const enter=async()=>{
    $('finder-open').click();const query=$('finder-query');query.value='>Automation Plant';query.dispatchEvent(new window.Event('input'));
    query.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key:'Enter'}));
    return wait(findSection,'Automation Plant catalog');
  };
  const n=h.get('SELECT total_changes() n').n;
  let section=await enter();
  assert.equal(count(),0);assert.match(section.textContent,/Not inspected/);
  let click=()=>buttons('Discover bundled MCP connector capabilities',section).click();
  click();await wait(()=>section.textContent.includes('Declared capabilities inspected'),'actual discovery');
  assert.equal(count(),1);
  for(const name of expectedNames)assert.match(section.textContent,new RegExp(name));
  assert.match(section.textContent,/Connection, permission and storage availability not verified/);
  assert.equal(h.get('SELECT total_changes() n').n,n);
  assert.deepEqual(calls.filter(c=>c[0]==='mcpConnectorCatalog'),[['mcpConnectorCatalog','w']]);
  for(const forge of [
    v=>({...v,worldId:'foreign'}),v=>({...v,extra:'PRIVATE_FORGED'}),v=>({...v,modes:Array(1)}),
    v=>({...v,modes:Array(100).fill(v.modes[0])}),
    v=>({...v,modes:[v.modes[0],v.modes[0],v.modes[2],v.modes[3]]}),
    v=>{v.modes[0].tools[0].name='PRIVATE_FORGED';return v;},
    v=>{v.modes[0].tools[0].input='PRIVATE_FORGED';return v;},
  ]){
    alter=forge;click();await wait(()=>section.textContent.includes('unavailable'),'invalid result refused');
    assert.doesNotMatch(section.textContent,/PRIVATE_FORGED|receipt_evidence/);
  }
  alter=null;
  const holdClick=async()=>{hold=true;release=null;click();await wait(()=>release,'held catalogue');};
  await holdClick();const old=section,oldButton=buttons('Discover bundled MCP connector capabilities',old),before=count();
  // Same-route Finder reopen invalidates the old connected controls before redraw.
  section=await enter();assert.equal(old.isConnected,false);release();hold=false;
  oldButton.click();assert.equal(count(),before);
  assert.doesNotMatch(section.textContent,/receipt_evidence/);
  await holdClick();const stopped=section;$('stop').click();assert.equal(stopped.isConnected,false);release();hold=false;
  await wait(()=>active.paused===false,'resumed');section=await wait(findSection,'new view');
  await holdClick();const resumed=section;$('stop').click();assert.equal(resumed.isConnected,false);release();hold=false;
  await wait(()=>active.paused===true,'stopped');section=await wait(findSection,'new view after stop');
  await holdClick();const oldWorld=section;active={id:'other',root:second,paused:true};hub.open(active.id,active.root,{paused:true});await update();
  assert.equal(oldWorld.isConnected,false);release();hold=false;
  await new Promise(r=>setTimeout(r,20));assert.doesNotMatch(panel.textContent,/receipt_evidence/);
  assert.ok(calls.every(c=>!['mcpEvidence','resourceMcpReview','resourceMcpDispatch','harnessWorkflowRun','harnessWorkflowDecide','harnessWorkflowSave','harnessWorkflowCancel'].includes(c[0])));
});
