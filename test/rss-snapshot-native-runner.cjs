// Opt-in development-only isolated Electron runner. Real pinned Chromium XML
// parser, source Station UI, real local Harness fixture and production preload.
// No live feed, no network transport, no native install/platform claim.
'use strict';
const {app,BrowserWindow,ipcMain,session}=require('electron');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {HarnessHub}=require('../src/harness/desktop');
const display=require('../src/core/display');
const root=path.resolve(__dirname,'..'),sandbox=process.argv.at(-1);
app.setPath('userData',path.join(sandbox,'user-data'));
app.commandLine.appendSwitch('ozone-platform','headless');
app.commandLine.appendSwitch('headless');
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
let win,hub;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=async(source)=>{try{return await win.webContents.executeJavaScript(source,true);}catch(e){console.error("FAILED SOURCE",source.slice(0,500));throw e;}};
async function wait(source,why){for(let i=0;i<200;i++){if(await check(source))return;await sleep(20);}assert.fail(why);}
const quoted=JSON.stringify;
const section='document.querySelector(\'[aria-label="Offline publication snapshot comparison"]\')';
const report=section+'?.querySelector(\'[aria-label="Compared publication metadata"]\')';
const list=(entries,channel='Station publications',link='https://private-source.invalid/PRIVATE_CHANNEL')=>
 '<rss version="2.0"><channel><title>'+channel+'</title><link>'+link+'</link><description><![CDATA[<img src="https://external.invalid/x">]]></description>'+entries.join('')+'</channel></rss>';
const item=(id,title,date)=>'<item><guid>'+id+'</guid><title>'+title+'</title>'+(date===undefined?'':'<pubDate>'+date+'</pubDate>')+'<description><![CDATA[<script>fetch("https://external.invalid/private")</script>]]></description><enclosure url="https://external.invalid/media" length="4" type="audio/mpeg"/></item>';
const a=list([item('PRIVATE_GUID_A','Historic item','Fri, 25 Dec 2026 12:00:00 -0600'),item('PRIVATE_GUID_B','Old title','Fri, 25 Dec 2026 18:00:00 GMT'),item('PRIVATE_GUID_C','Earlier only'),item('PRIVATE_GUID_D','Unknown date','invalid earlier'),item('PRIVATE_GUID_E','Date added')]);
const b=list([item('PRIVATE_GUID_A','Historic item','Fri, 25 Dec 2026 18:00:00 GMT'),item('PRIVATE_GUID_B','Revised title','Sat, 26 Dec 2026 18:00:00 GMT'),item('PRIVATE_GUID_D','Unknown date','invalid later'),item('PRIVATE_GUID_E','Date added','Sat, 26 Dec 2026 18:00:00 GMT'),item('PRIVATE_GUID_F','&lt;img src="https://external.invalid/title"&gt;')]);
async function main(){
 const aWorld={id:'rss-a',root:path.join(sandbox,'a'),paused:true},bWorld={id:'rss-b',root:path.join(sandbox,'b'),paused:true};fs.mkdirSync(aWorld.root);fs.mkdirSync(bWorld.root);
 let current=aWorld,holdPause=false,pauseDone,holdState=false,stateDone;
 hub=new HarnessHub({chat:()=>assert.fail('no model')});
 const api=hub.actions(()=>current),h=hub.open(aWorld.id,aWorld.root,{paused:true}).harness;
 hub.open(bWorld.id,bWorld.root,{paused:true});h.memory.create({scope:'colony',title:'Existing saved note',body:'Retained unchanged'});
 const calls=[],network=[];
 win=new BrowserWindow({show:false,webPreferences:{preload:path.join(root,'src/desktop/preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 win.webContents.session.webRequest.onBeforeRequest({urls:['<all_urls>']},(details,cb)=>{
  if(/^(?:https?|wss?):/i.test(details.url)){network.push(details.url);cb({cancel:true});}else cb({cancel:false});
 });
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 ipcMain.handle('liminal2d:call',async(event,name,args,scope)=>{
  if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)return {error:'Invalid test frame'};
  calls.push(name);
  try{
   if(name==='summary')return {value:{worldId:current.id,worldLabel:'Archive',projects:[],receipts:[],jobs:[],events:[],paused:current.paused}};
   if(name==='displayGet')return {value:{prefs:{...display.DEFAULTS,idleMinutes:0},gpu:{drawing:true}}};
   if(name==='cinematicGet')return {value:{opening:false}};
   if(scope!==current.id)return {error:'Wrong scope'};
   if(name==='pause'){
    if(holdPause)return await new Promise(resolve=>pauseDone=ok=>{if(ok){current.paused=args[0];resolve({value:true});}else resolve({error:'Fixture pause failed'});});
    current.paused=args[0];return {value:true};
   }
   if(!Object.hasOwn(api,name))return {error:'Unavailable fixture action'};
   if(name==='harnessState'&&holdState)return await new Promise(resolve=>stateDone=()=>resolve({value:api[name](...args)}));
   return {value:api[name](...args)};
  }catch(e){return {error:e.message};}
 });
 win.webContents.on('console-message',(_e,d)=>console.error('RENDERER',String(d?.message ?? d).slice(0,500)));
 await win.loadFile(path.join(root,'src/ui/index.html'));
 await wait('!!document.querySelector(\'#district-strip [data-district="archive"]\')','actual Station shell');
 // Native parser direct tests use the shipped module and real renderer XML.
 const compare=async(x,y)=>check(`(async()=>{const {compareRssSnapshots}=await import('./rss-snapshot.mjs');try{return {value:compareRssSnapshots(${quoted(x)},${quoted(y)})}}catch(e){return {error:e.message}}})()`);
 const {value:v}=await compare(a,b);assert.ok(v);assert.deepEqual([v.beforeCount,v.afterCount,v.newlyListed.length,v.noLongerListed.length,v.changed.length,v.unchanged.length,v.indeterminate.length],[5,5,1,1,2,1,1]);
 assert.equal(v.unchanged[0].date.value,'2026-12-25T18:00:00.000Z');assert.equal(v.changed[0].fields.join(','),'title,reported date metadata');
 assert.equal(v.indeterminate[0].before.date.state,'unavailable');assert.equal(v.indeterminate[0].after.date.state,'unavailable');
 assert.doesNotMatch(JSON.stringify(v),/PRIVATE_GUID|PRIVATE_CHANNEL|external\.invalid\/private|invalid earlier|invalid later/);
 const valid=list([item('GUID','Title')]);
 for(const malformed of [
  '<!DOCTYPE rss [<!ENTITY x SYSTEM "https://external.invalid/entity">]>'+valid,
  '<?xml-stylesheet href="https://external.invalid/style"?>'+valid,
  valid.replace('<channel>','<channel xmlns:evil="https://external.invalid/ns">'),
  valid.replace('<channel>','<channel xmlns="urn:unsupported">'),
  valid.replace('<channel>','<channel><foo xmlns="urn:unsupported"/>'),
  valid.replace('<rss version="2.0">','<rss version="2.0" version="2.0">'),
  valid.replace('</item>','</channel>'),valid+'<rss version="2.0"/>',
  valid.replace('<guid>GUID</guid>','<guid>GUID</guid><guid>GUID2</guid>'),
  valid.replace('<title>Title</title>','<title>Title</title><title>Duplicate</title>'),
  valid.replace('<item>','<item><pubDate>bad</pubDate><pubDate>bad2</pubDate>'),
  valid.replace('<channel>','<channel><title>Other</title>'),
  valid.replace('<guid>GUID</guid>','<guid> GUID </guid>'),
  valid.replace('<title>Station publications</title>','<title> Station publications </title>'),
  valid.replace('<title>Title</title>','<title> Title </title>'),
  valid.replace('https://private-source.invalid/PRIVATE_CHANNEL',' https://private-source.invalid/PRIVATE_CHANNEL '),
  valid.replace('<channel>','<channel><script>unexpected</script>'),
  valid.replace('<item>','<item><img src="https://external.invalid/unknown"/>'),
  valid.replace('<rss version="2.0">','<rss version="2.0"><unknown/>'),
  valid.replace('<description><![CDATA[<img src="https://external.invalid/x">]]></description>','<description><img src="https://external.invalid/nested"/></description>'),
  valid.replace('<guid>GUID</guid>',''),valid.replace('<title>Title</title>','<title><b>Nested</b></title>'),
  list([item('same','One'),item('same','Two')]),list(Array.from({length:101},(_,i)=>item('g'+i,'Title'))),
  valid.replace('Title','x'.repeat(201)),valid.replace('GUID','x'.repeat(513)),valid.replace('Title','bad\u202e title'),
  valid.replace('<description><![CDATA[<img src="https://external.invalid/x">]]></description>','<description>'+'<a>'.repeat(30)+'</a>'.repeat(30)+'</description>'),
  valid.replace('<channel>','<channel>'+'<a/>'.repeat(4097)),
  valid.replace('Title','é'.repeat(70000)),list([], 'Station publications','javascript:alert(1)'),
  list([], 'Station publications','https://u:p@private-source.invalid'),list([], 'Wrong channel'),
  list([], 'Station publications','https://other.invalid/feed')
 ]){
  assert.ok((await compare(valid,malformed)).error,'malformed/foreign snapshot accepted');
 }
 for(const date of ['Fri, 30 Feb 2026 12:00 GMT','Sat, 25 Dec 2026 12:00 GMT','25 Dec 2026 25:00 GMT','25 Dec 2026 12:00 -0000','25 Dec 2026 12:00 +2560','25 Dec 2026 12:00 EST','nonsense']){
  const r=(await compare(list([item('g','same',date)]),list([item('g','same',date)]))).value;
  assert.equal(r.indeterminate.length,1);assert.equal(r.indeterminate[0].before.date.state,'unavailable');
 }
 const benign=valid.replace('<channel>','<channel><image><url>https://external.invalid/never-opened</url><title>Artwork</title><link>https://external.invalid/never-opened</link></image><category>One</category><category>Two</category><skipHours><hour>1</hour><hour>2</hour></skipHours>');
 assert.equal((await compare(valid,benign)).value.unchanged.length,1);
 const xmlDecl='<?xml version="1.0" encoding="UTF-8"?>'+valid;
 assert.equal((await compare(xmlDecl,valid)).value.unchanged.length,1);
 // Mounted actual Memory Archive. Feature itself sends no native IPC.
 const btn=(name)=>`[...document.querySelectorAll('button')].find(b=>b.textContent===${quoted(name)})`;
 await check(`document.querySelector('#district-strip [data-district="archive"]').click();${btn('Memory Archive')}.click();`);
 await wait(`!!(${section})`,'actual publication panel');
 assert.ok(await check('!!document.querySelector(".memory-archive") && !!document.querySelector(\'[aria-label="Offline research collection"]\')'));
 const changes=h.get('SELECT total_changes() n').n,events=h.events.list({limit:1000});
 const fill=`(()=>{const s=${section},x=s.querySelector('textarea[aria-label="Earlier RSS 2.0 snapshot"]'),y=s.querySelector('textarea[aria-label="Later RSS 2.0 snapshot"]'),c=s.querySelector('input[type="checkbox"]');x.value=${quoted(a)};x.dispatchEvent(new Event('input'));y.value=${quoted(b)};y.dispatchEvent(new Event('input'));c.checked=true;c.dispatchEvent(new Event('change'));})()`;
 const clicked=`${btn('Compare supplied RSS snapshots')}.click()`;
 assert.ok(await check(`${btn('Compare supplied RSS snapshots')}.disabled`));
 await check(fill);const ipcBefore=calls.length;await check(clicked);assert.equal(calls.length,ipcBefore);
 await wait(`!!(${report})`,'actual comparison');
 const shown=await check(`${report}.textContent`);assert.match(shown,/Newly listed · 1/);assert.match(shown,/No longer listed · 1/);assert.match(shown,/Changed title\/date metadata · 2/);assert.match(shown,/Date unavailable for comparison · 1/);
 assert.match(shown,/<img src="https:\/\/external\.invalid\/title">/);assert.equal(await check(`${report}.querySelectorAll('img,script,a,iframe').length`),0);
 assert.doesNotMatch(shown,/PRIVATE_GUID|PRIVATE_CHANNEL|invalid earlier|invalid later/);
 assert.equal(h.get('SELECT total_changes() n').n,changes);assert.deepEqual(h.events.list({limit:1000}),events);
 // Edits invalidate consent/result. Retained controls behind modal cannot act.
 await check(`${section}.querySelector('textarea').dispatchEvent(new Event('input'))`);assert.equal(await check(`!!(${report})`),false);assert.ok(await check(`${btn('Compare supplied RSS snapshots')}.disabled`));
 await check(fill);await check(clicked);
 await check(`window.__oldRss={section:${section},inputs:[...(${section}).querySelectorAll('textarea')],button:${btn('Compare supplied RSS snapshots')}}; document.getElementById('finder-open').click();`);
 assert.ok(await check(`window.__oldRss.inputs.every(e=>e.value==='') && !(${report}) && document.getElementById('finder-dialog').open`));
 await check('window.__oldRss.button.click()');assert.equal(await check(`!!(${report})`),false);
 await check('document.getElementById("finder-close").click()');await check(fill);await check(clicked);
 async function reopen(){await check('(()=>{document.getElementById("finder-open").click();const q=document.getElementById("finder-query");q.value=">MEM";q.dispatchEvent(new Event("input"));q.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));})()');await wait(`!!(${section})`,'reopened publication panel');}
 async function press(ok){
  holdPause=true;pauseDone=null;await check(`window.__oldRss={section:${section},inputs:[...(${section}).querySelectorAll('textarea')],button:${btn('Compare supplied RSS snapshots')}};document.getElementById('stop').click();`);
  assert.ok(await check(`!window.__oldRss.section.isConnected && window.__oldRss.inputs.every(e=>e.value==='') && !(${section}) && !!document.querySelector('.memory-archive')`));
  for(let i=0;i<100&&!pauseDone;i++)await sleep(5);assert.ok(pauseDone);await check('window.__oldRss.button.click()');pauseDone(ok);holdPause=false;
  if(ok)await wait(`!!(${section})`,'fresh publication after successful transition');else{await sleep(40);assert.equal(await check(`!!(${section})`),false);await reopen();}
 }
 await press(false);assert.equal(aWorld.paused,true);await check(fill);await check(clicked);await press(true);assert.equal(aWorld.paused,false);
 await check(fill);await check(clicked);await press(false);assert.equal(aWorld.paused,false);await check(fill);await check(clicked);await press(true);assert.equal(aWorld.paused,true);
 await check(fill);await check(clicked);
 await check(`window.__oldRss={section:${section},inputs:[...(${section}).querySelectorAll('textarea')],button:${btn('Compare supplied RSS snapshots')}};`);
 holdState=true;stateDone=null;current=bWorld;win.webContents.send('liminal2d:updated');
 for(let i=0;i<100&&!stateDone;i++)await sleep(10);assert.ok(stateDone);
 assert.ok(await check(`!window.__oldRss.section.isConnected && window.__oldRss.inputs.every(e=>e.value==='') && !(${section})`));
 await check('window.__oldRss.button.click()');holdState=false;stateDone();await sleep(80);assert.equal(await check(`!!(${section})`),false);
 assert.deepEqual(network,[],'no observed external URL requests');
 console.log('RSS_NATIVE_OK '+JSON.stringify({engine:process.versions.chrome,metadataGroups:5,externalRequests:network.length,actualMounted:true}));
}
app.whenReady().then(main).then(()=>{win?.destroy();hub?.closeAll();app.exit(0);}).catch(e=>{console.error(e);win?.destroy();hub?.closeAll();app.exit(1);});
