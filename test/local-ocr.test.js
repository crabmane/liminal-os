const {test}=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {EventEmitter}=require('node:events');
const {createLocalOcrSession,normalizeImage,readSelected,trustedEngine,LIMIT}=require('../src/desktop/local-ocr-session');
const pgm=fs.readFileSync(path.join(__dirname,'fixtures/local-ocr-synthetic.pgm'));
const makePgm=(w,h)=>Buffer.concat([Buffer.from('P5\n'+w+' '+h+'\n255\n'),Buffer.alloc(w*h,200)]);
function bmp(pgm,reverse=false){
 const {width:w,height:h,pgm:canonical}=normalizeImage(pgm),p=canonical.subarray(canonical.length-w*h);
 const stride=Math.ceil(w*3/4)*4,b=Buffer.alloc(54+stride*h);b.write('BM');b.writeUInt32LE(b.length,2);b.writeUInt32LE(54,10);b.writeUInt32LE(40,14);b.writeInt32LE(w,18);b.writeInt32LE(reverse?-h:h,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);b.writeUInt32LE(stride*h,34);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)b.fill(p[y*w+x],54+stride*(reverse?y:h-y-1)+x*3,54+stride*(reverse?y:h-y-1)+x*3+3);
 return b;
}
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-ocr-'));const file=path.join(dir,'fixture.pgm');fs.writeFileSync(file,pgm);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,file};
}
function session(file,extra={}){
 let scope={organizationId:'o',worldId:'w',instance:{},owner:{}},allowed=true;
 const s=createLocalOcrSession({scope:()=>scope,canProceed:()=>allowed,choose:async()=>file,confirm:async()=>true,engine:()=> 'fixture',...extra});
 return {s,scope:()=>scope,change:()=>{scope={...scope,worldId:'new'};},stop:()=>{allowed=false;s.clear();}};
}
const input=()=>({ticket:randomUUID()});
function fakeChild(){
 const c=new EventEmitter();c.stdin=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.kills=0;c.stdin.end=b=>{c.input=Buffer.from(b);c.stdin.emit('finish');};c.kill=()=>{c.kills++;};
 c.finish=(bytes=Buffer.from('actual fixture response'),code=0)=>{c.stdout.emit('data',bytes);c.stdout.emit('end');c.stderr.emit('end');c.emit('close',code,null);};return c;
}
const immediate=()=>new Promise(r=>setImmediate(r));
test('strict raster bounds, canonical exact bytes, BMP orientation and padding',()=>{
 const p=makePgm(3,2);a.deepEqual(normalizeImage(bmp(p)).pgm,p);a.deepEqual(normalizeImage(bmp(p,true)).pgm,p);
 a.equal(normalizeImage(makePgm(2048,2048)).width,2048);
 for(const v of [Buffer.from('P5\n2049 1\n255\nA'),Buffer.from('P5\n# hidden\n1 1\n255\nA'),Buffer.concat([p,Buffer.alloc(1)]),p.subarray(0,-1),Buffer.from('P5\n01 1\n255\nA')])a.throws(()=>normalizeImage(v));
 for(const [off,val] of [[2,1],[6,1],[10,53],[14,108],[18,0],[22,-2147483648],[30,1],[34,1],[46,1],[50,1]]){const b=bmp(p);b.writeInt32LE(val,off);a.throws(()=>normalizeImage(b));}
 const b=bmp(p);b[63]=1;a.throws(()=>normalizeImage(b));const forged=Buffer.from(p);Object.defineProperty(forged,'length',{value:2});a.throws(()=>normalizeImage(forged));
});
test('selected physical regular file only; alias, FIFO, directory and overbounds refuse',t=>{
 const {dir,file}=fixture(t);a.equal(readSelected(file).width,460);
 const sym=path.join(dir,'alias');fs.symlinkSync(file,sym);a.throws(()=>readSelected(sym));a.throws(()=>readSelected(dir));
 const hard=path.join(dir,'hard');fs.linkSync(file,hard);a.throws(()=>readSelected(file));fs.unlinkSync(hard);
 const fifo=path.join(dir,'fifo');if(process.platform==='linux'){require('node:child_process').execFileSync('/usr/bin/mkfifo',[fifo]);a.throws(()=>readSelected(fifo));}
 const huge=path.join(dir,'huge');fs.writeFileSync(huge,Buffer.alloc(LIMIT.raw+1));a.throws(()=>readSelected(huge));
});
test('actual fixed Tesseract English recognition for original safe image and BMP',async t=>{
 try{trustedEngine();}catch{t.skip('Trusted fixed optional Linux Tesseract/English model unavailable');return;}
 const {dir,file}=fixture(t);const other=path.join(dir,'fixture.bmp');fs.writeFileSync(other,bmp(pgm));
 for(const p of [file,other]){const {s}=session(p,{engine:trustedEngine});const v=await s.actions.localOcrRun(input());a.equal(v.status,'recognized');a.equal(v.text,'LIMINAL OCR\nLOCAL TEST\n');a.deepEqual(s.observeCleanup(),{active:false,pending:false,failed:false});}
});
test('native selection/approval and changed bytes refuse before launch; no caller path',async t=>{
 const {file}=fixture(t);let calls=0;const launch=()=>{calls++;throw Error();};
 for(const confirm of [async()=>false,async()=>{fs.appendFileSync(file,'X');return true;}]){const {s}=session(file,{confirm,launch});a.equal((await s.actions.localOcrRun(input())).status,'unavailable');fs.writeFileSync(file,pgm);}
 const {s}=session(file,{launch});let traps=0;for(const v of [{...input(),path:file},{get ticket(){traps++;return randomUUID();}},new Proxy(input(),{ownKeys(){traps++;return [];}})])await a.rejects(s.actions.localOcrRun(v));a.equal(traps,0);a.equal(calls,0);
});
test('fixed native wire, no path/env forwarding; cancellation waits for actual close',async t=>{
 const {file}=fixture(t),c=fakeChild();let calls=0;
 const {s}=session(file,{launch:(exe,args,options)=>{calls++;a.equal(exe,'/usr/bin/tesseract');a.deepEqual(args,['stdin','stdout','--tessdata-dir','/usr/share/tesseract-ocr/5/tessdata','-l','eng','--psm','6','--dpi','300']);a.deepEqual(options,{cwd:'/',env:{PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8',LANG:'C.UTF-8',OMP_THREAD_LIMIT:'1'},shell:false,stdio:['pipe','pipe','pipe']});return c;}});
 const k=input(),pending=s.actions.localOcrRun(k);await immediate();a.equal(calls,1);a.deepEqual(c.input,pgm);a.equal(s.observeCleanup().active,true);
 s.actions.localOcrCancel(k);a.equal((await pending).status,'unavailable');a.equal(c.kills,1);a.equal(s.observeCleanup().pending,true);
 c.emit('exit',0,null);await a.rejects(s.actions.localOcrRun(input()));c.finish();a.equal(s.observeCleanup().pending,false);
});
test('stale held chooser, native approval and child are refused',async t=>{
 const {file}=fixture(t);let calls=0;
 for(const held of ['choose','confirm']){
  let release;const waiting=new Promise(r=>release=r);const n=session(file,{[held]:()=>waiting,launch:()=>{calls++;throw Error();}}),p=n.s.actions.localOcrRun(input());
  await immediate();n.s.clear();release(held==='choose'?file:true);a.equal((await p).status,'unavailable');
 }
 const c=fakeChild(),n=session(file,{launch:()=>{calls++;return c;}}),p=n.s.actions.localOcrRun(input());await immediate();n.change();c.finish();a.equal((await p).status,'unavailable');a.equal(calls,1);
});
test('strict output and actual termination failure refuse without carrying messages',async t=>{
 const {file}=fixture(t);
 for(const v of [Buffer.from([0xff]),Buffer.from('secret: synthetic'),Buffer.from('sk-ABCDEFGHIJKLMNOPQRSTUVWX'),Buffer.from('x\u200by'),Buffer.alloc(LIMIT.output+1,65)]){
  const c=fakeChild(),{s}=session(file,{launch:()=>c}),p=s.actions.localOcrRun(input());await immediate();c.finish(v);const r=await p;a.equal(r.status,'unavailable');a.equal(Object.hasOwn(r,'text'),false);
 }
 const c=fakeChild(),{s}=session(file,{launch:()=>c}),p=s.actions.localOcrRun(input());await immediate();c.finish(Buffer.from('not published'),1);a.equal((await p).status,'unavailable');
});
test('actual timeout holds lane until close even when kill is ignored',async t=>{
 const {file}=fixture(t),c=fakeChild();const {s}=session(file,{launch:()=>c}),p=s.actions.localOcrRun(input());
 a.equal((await p).status,'unavailable');a.equal(c.kills,1);a.equal(s.observeCleanup().pending,true);await a.rejects(s.actions.localOcrRun(input()));c.finish();a.equal(s.observeCleanup().pending,false);
});
test('normal quit waits for OCR process actual close before declaring cleanup',async t=>{
 const {file}=fixture(t),c=fakeChild(),{s}=session(file,{launch:()=>c});
 const {createBroadcastShutdown,observeBroadcastCleanup}=require('../src/desktop/broadcast-shutdown');
 let waited=0,quit=0,warned=0,prevented=0;
 const barrier=createBroadcastShutdown({clear:s.clear,observe:()=>observeBroadcastCleanup(s),quit:()=>{quit++;},warn:async()=>{warned++;return false;},now:()=>waited*50,sleep:async()=>{waited++;c.finish();}});
 const pending=s.actions.localOcrRun(input());await immediate();a.equal(s.observeCleanup().active,true);
 a.equal(barrier.beforeQuit({preventDefault(){prevented++;}}),false);a.equal((await pending).status,'unavailable');await immediate();
 a.equal(prevented,1);a.equal(waited,1);a.equal(quit,1);a.equal(warned,0);a.equal(c.kills,1);a.equal(s.observeCleanup().pending,false);
});
test('actual native main and preload scope + Cancel-default binding contain only selected-file metadata',async t=>{
 const vm=require('node:vm'),main=fs.readFileSync(path.join(__dirname,'../src/desktop/main.js'),'utf8'),preload=fs.readFileSync(path.join(__dirname,'../src/desktop/preload.js'),'utf8');
 const start=main.indexOf('const localOcr=createLocalOcrSession('),end=main.indexOf('const ollamaVersion=',start),owner={},calls=[];let options,dialogAnswer={response:0},captured;
 const sandbox={createLocalOcrSession:v=>{captured=v;return {};},organizations:{selectedId:'x'},ACTIVE_ORGANIZATION:'x',broadcastScope:()=>({owner}),broadcastGuard:{dialog:async(p,fn)=>{calls.push(p);return fn(owner);},canProceed:()=>true},mall:()=>({isPaused:()=>false}),dialog:{showOpenDialog:async(w,v)=>{a.equal(w,owner);a.deepEqual(Array.from(v.properties),['openFile']);return {canceled:false,filePaths:['/fixture/selected.pgm']};},showMessageBox:async(w,v)=>{a.equal(w,owner);options=v;return dialogAnswer;}}};
 vm.runInNewContext(main.slice(start,end),sandbox);
 a.equal(await captured.choose(owner),'/fixture/selected.pgm');a.equal(await captured.confirm(owner,{width:1,height:2,bytes:13,digest:'a'.repeat(64)}),false);
 a.equal(options.defaultId,0);a.equal(options.cancelId,0);a.doesNotMatch(options.detail,/\/fixture|selected\.pgm/);a.match(options.detail,/a{64}/);
 dialogAnswer={response:1};a.equal(await captured.confirm(owner,{width:1,height:2,bytes:13,digest:'a'.repeat(64)}),true);a.deepEqual(calls,['advisory','advisory','advisory']);
 const {file}=fixture(t),{s}=session(file,{confirm:async()=>false}),i=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),j=main.indexOf('\n  });',i),win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};let handler,bridge;
 vm.runInNewContext(main.slice(i,j+6),{api:s.actions,win,worlds:{activeId:'w'},ipcMain:{handle:(_c,fn)=>handler=fn}});
 vm.runInNewContext(preload,{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await a.rejects(bridge.call('localOcrRun',input()));await a.rejects(bridge.scopedCall('wrong','localOcrRun',input()));a.equal((await handler({sender:win.webContents,senderFrame:{}},'localOcrRun',[input()],'w')).error,'Invalid sender.');
 a.equal((await bridge.scopedCall('w','localOcrRun',input())).status,'unavailable');
});
