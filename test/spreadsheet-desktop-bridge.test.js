const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {HarnessHub}=require('../src/harness/desktop'),{tempDir}=require('./tempdir');
test('actual Electron IPC handler and preload source preserve global three-argument bound, exact spreadsheet envelope',async t=>{
 const active={id:'sheet-native-a',root:tempDir('sheet-ipc-'),paused:true};
 const hub=new HarnessHub(),api=hub.actions(()=>active);t.after(()=>hub.closeAll());hub.open(active.id,active.root,{paused:true});
 const main=fs.readFileSync(require.resolve('../src/desktop/main.js'),'utf8');
 // Execute the unchanged actual registered handler with only its real lexical
 // dependencies substituted, not a reimplementation of the dispatcher.
 const head="  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {";
 const begin=main.indexOf(head),end=main.indexOf('\n  });',begin);assert.ok(begin>=0&&end>begin);
 const win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame},worlds={activeId:active.id};
 let handler,bridge;
 vm.runInNewContext(main.slice(begin,end+6),{api,win,worlds,ipcMain:{handle:(channel,fn)=>{assert.equal(channel,'liminal2d:call');handler=fn;}}});
 vm.runInNewContext(fs.readFileSync(require.resolve('../src/desktop/preload.js'),'utf8'),{require:name=>{assert.equal(name,'electron');return {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'mall');bridge=value;}},ipcRenderer:{invoke:(channel,...args)=>{assert.equal(channel,'liminal2d:call');return handler(event,...args);}}};}});
 const initial=await bridge.scopedCall(active.id,'harnessSpreadsheet');const cells=initial.cells;cells[0][0]='12';
 for(const payload of [{revision:null,cells,extra:true},[null,cells],null,{get revision(){throw Error('getter invoked');},cells},new Proxy({revision:null,cells},{ownKeys(){throw Error('proxy invoked');}})]){
   await assert.rejects(bridge.scopedCall(active.id,'harnessSpreadsheetSave',active.id,initial.scope,payload),/Invalid spreadsheet save/);
 }
 await assert.rejects(bridge.scopedCall(active.id,'harnessSpreadsheetSave',active.id,initial.scope,null,cells),/Unknown operation/);
 await assert.rejects(bridge.scopedCall('wrong','harnessSpreadsheetSave',active.id,initial.scope,{revision:null,cells}),/active world changed/);
 assert.equal(api.harnessSpreadsheet().revision,null);
 const result=await bridge.scopedCall(active.id,'harnessSpreadsheetSave',active.id,initial.scope,{revision:null,cells});
 assert.equal(result.cells[0][0],'12');assert.notEqual(result.revision,null);
 await assert.rejects(bridge.scopedCall(active.id,'harnessSpreadsheetSave',active.id,initial.scope,{revision:null,cells}),/changed/);
 assert.equal(api.harnessSpreadsheet().revision,result.revision);
});
