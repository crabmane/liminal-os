const {test}=require('node:test');
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{EventEmitter}=require('node:events');
const {createLocalSpeechSession,plainText,anonymousText,canonicalWav,engineIdentity,LIMIT}=require('../src/desktop/local-speech-session');
const phrase='Liminal local speech test.',hash=crypto.createHash('sha256').update(phrase).digest('hex');
const input=(text=phrase)=>({ticket:crypto.randomUUID(),text});
const tick=()=>new Promise(r=>setImmediate(r));
function fake(){
 const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.kills=0;c.kill=signal=>{a.equal(signal,'SIGKILL');c.kills++;};
 c.finish=(pcm=Buffer.from([1,0,254,255]),code=0)=>{c.stdout.emit('data',pcm);c.stdout.emit('end');c.stderr.emit('end');c.emit('close',code,null);};return c;
}
function session(extra={}){
 let current={organizationId:'o',worldId:'a',instance:{},owner:{}},allowed=true,opens=0,closes=0,verified=0,confirmations=[];
 const s=createLocalSpeechSession({scope:()=>current,canProceed:()=>allowed,engine:()=> 'trusted fixture',confirm:async(_owner,v)=>{confirmations.push(v);return true;},
  openText:text=>{a.equal(text,phrase);opens++;return {fd:99,verify(){verified++;},close(){closes++;}};},...extra});
 return {s,move:()=>{current={...current,worldId:'b'};},stop:()=>{allowed=false;s.clear();},counts:()=>({opens,closes,verified,confirmations})};
}
test('strict ASCII owner text, no markup, URI, secret-shaped, invisible or unbounded input',()=>{
 a.equal(plainText(phrase),phrase);a.equal(plainText('Please read this short note, thank you!'),'Please read this short note, thank you!');
 a.equal(plainText('A'.repeat(160)).length,160);
 for(const v of [null,'',{},' A','A ','A  B','123','A'.repeat(161),Array(26).fill('a').join(' '),'A\nB','A\tB','A\u200bB','中文','https example','file report','api key here','password is synthetic','sk-ABCDEFGHIJKLMNOPQRSTUVWX','<b>Hello</b>','Hello: test','Hello /etc/passwd','A & B'])a.throws(()=>plainText(v));
});
test('anonymous exact tmpfs regular descriptor, no named link, byte proof and close',t=>{
 let f;try{f=anonymousText(phrase);}catch{t.skip('Linux anonymous tmpfs descriptor unavailable');return;}
 const d=fs.fstatSync(f.fd,{bigint:true});a.equal(d.isFile(),true);a.equal(d.nlink,0n);a.equal(d.mode&0o777n,0o600n);a.equal(d.size,BigInt(phrase.length));
 a.equal(fs.statfsSync('/proc/self/fd/'+f.fd,{bigint:true}).type,0x1021994n);
 a.match(fs.readlinkSync('/proc/self/fd/'+f.fd),/deleted\)$/);
 f.verify();const b=Buffer.alloc(phrase.length);a.equal(fs.readSync(f.fd,b,0,b.length,0),b.length);a.equal(b.toString(),phrase);
 fs.writeSync(f.fd,Buffer.from('X'),0,1,0);a.throws(f.verify);f.close();f.close();a.throws(()=>fs.fstatSync(f.fd));
});
test('actual installed fixed FFmpeg/libflite synthesizes bounded canonical speech, no named file or user args',async t=>{
 try{engineIdentity();const fd=anonymousText(phrase);fd.close();const description=require('node:child_process').execFileSync('/usr/bin/ffmpeg',['-hide_banner','-h','filter=flite'],{encoding:'utf8',timeout:3000,maxBuffer:32768,env:{PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8'}});if(!description.includes('Filter flite'))throw Error();}catch{t.skip('Optional trusted local FFmpeg/libflite or anonymous tmpfs unavailable');return;}
 const owner={organizationId:'o',worldId:'w',owner:{},instance:{}},s=createLocalSpeechSession({scope:()=>owner,canProceed:()=>true,confirm:async(_o,v)=>{a.equal(v.text,phrase);a.equal(v.sha256,hash);return true;}});
 const v=await s.actions.localSpeechRun(input());a.equal(v.status,'rendered');a.equal(v.sha256,hash);const wav=Buffer.from(v.wav);
 a.equal(wav.toString('ascii',0,4),'RIFF');a.equal(wav.readUInt32LE(4),wav.length-8);a.equal(wav.readUInt32LE(24),16000);a.equal(wav.readUInt16LE(22),1);a.equal(wav.readUInt16LE(34),16);a.equal(wav.readUInt32LE(40),wav.length-44);
 a.ok(wav.length>16044&&wav.length<=480044);a.ok(wav.subarray(44).some(n=>n!==0));a.deepEqual(s.observeCleanup(),{active:false,pending:false,failed:false});
});
test('bounded PCM exact canonical header and samples, no truncated/silent/surplus success',()=>{
 const pcm=Buffer.from([1,0,254,255]);const out=canonicalWav(pcm);a.equal(out.readUInt32LE(4),40);a.equal(out.readUInt32LE(40),4);a.deepEqual(out.subarray(44),pcm);
 a.equal(canonicalWav(Buffer.alloc(LIMIT.pcm,1)).length,LIMIT.pcm+44);
 for(const v of [Buffer.alloc(0),Buffer.alloc(2),Buffer.from([1]),Buffer.alloc(LIMIT.pcm+2,1)])a.throws(()=>canonicalWav(v));
 const forged=Buffer.from(pcm);Object.defineProperty(forged,'length',{value:3});a.throws(()=>canonicalWav(forged));
});
test('strict input snapshot rejects getter/proxy/extra fields without callback; denied or stale native approval opens no fd',async()=>{
 let traps=0,calls=0;
 const bad=[{...input(),path:'/tmp/not-read'},{...input(),[Symbol('extra')]:true},new Proxy(input(),{ownKeys(){traps++;return [];}}),{ticket:crypto.randomUUID(),get text(){traps++;return phrase;}}];
 const n=session({launch:()=>{calls++;throw Error();}});for(const v of bad)await a.rejects(n.s.actions.localSpeechRun(v));a.equal(traps,0);a.equal(n.counts().opens,0);
 const denied=session({confirm:async()=>false,launch:()=>{calls++;throw Error();}});a.equal((await denied.s.actions.localSpeechRun(input())).status,'unavailable');a.equal(denied.counts().opens,0);
 let resolve;const stale=session({confirm:()=>new Promise(r=>resolve=r),launch:()=>{calls++;throw Error();}}),p=stale.s.actions.localSpeechRun(input());await tick();stale.s.clear();resolve(true);a.equal((await p).status,'unavailable');a.equal(stale.counts().opens,0);a.equal(calls,0);
});
test('fixed exact FFmpeg args/env/fd, exact native text hash, no text in response or args, one-shot open close',async()=>{
 const c=fake(),n=session({launch:(exe,args,options)=>{a.equal(exe,'/usr/bin/ffmpeg');a.deepEqual(args,['-hide_banner','-loglevel','error','-nostdin','-threads','1','-filter_threads','1','-f','lavfi','-i','flite=textfile=/proc/self/fd/3:voice=slt','-ar','16000','-ac','1','-c:a','pcm_s16le','-f','s16le','pipe:1']);a.deepEqual(options,{cwd:'/',env:{PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8',LANG:'C.UTF-8',OMP_THREAD_LIMIT:'1'},shell:false,stdio:['ignore','pipe','pipe',99]});return c;}});
 const k=input(),pending=n.s.actions.localSpeechRun(k);await tick();a.deepEqual(n.counts(),{opens:1,closes:1,verified:2,confirmations:[{text:phrase,sha256:hash,language:'English synthetic voice'}]});
 c.finish();const v=await pending;a.equal(v.status,'rendered');a.equal(v.ticket,k.ticket);a.equal(Object.hasOwn(v,'text'),false);a.deepEqual(Buffer.from(v.wav).subarray(44),Buffer.from([1,0,254,255]));a.deepEqual(n.s.observeCleanup(),{active:false,pending:false,failed:false});
});
test('child cancellation/timeout retains one lane until real close; no late success or overlap',async()=>{
 for(const timeout of [false,true]){
  const c=fake(),n=session({launch:()=>c}),k=input(),p=n.s.actions.localSpeechRun(k);await tick();
  if(!timeout)n.s.actions.localSpeechCancel({ticket:k.ticket});
  a.equal((await p).status,'unavailable');a.equal(c.kills,1);a.equal(n.s.observeCleanup().pending,true);
  c.emit('exit',0,null);await a.rejects(n.s.actions.localSpeechRun(input()));c.finish();a.equal(n.s.observeCleanup().pending,false);
 }
});
test('strict output cap, stderr, code, world drift, no partial success; close fd after spawn throw',async()=>{
 for(const mode of ['odd','silent','large','stderr','failed','world']){
  const c=fake(),n=session({launch:()=>c}),p=n.s.actions.localSpeechRun(input());await tick();
  if(mode==='stderr')c.stderr.emit('data',Buffer.alloc(LIMIT.stderr+1,65));
  if(mode==='world')n.move();
  c.finish(mode==='odd'?Buffer.from([1]):mode==='silent'?Buffer.alloc(4):mode==='large'?Buffer.alloc(LIMIT.pcm+2,1):undefined,mode==='failed'?1:0);
  const v=await p;a.equal(v.status,'unavailable');a.equal(Object.hasOwn(v,'wav'),false);a.equal(n.counts().closes,1);
 }
 const thrown=session({launch:()=>{throw Error('fixture secret');}});a.equal((await thrown.s.actions.localSpeechRun(input())).status,'unavailable');a.equal(thrown.counts().closes,1);
});
test('actual main native exact text review Cancel-default and active world scoped bridge',async()=>{
 const vm=require('node:vm'),path=require('node:path'),main=fs.readFileSync(path.join(__dirname,'../src/desktop/main.js'),'utf8'),preload=fs.readFileSync(path.join(__dirname,'../src/desktop/preload.js'),'utf8');
 const start=main.indexOf('const localSpeech=createLocalSpeechSession('),end=main.indexOf('const clearBroadcast=',start);let binding,options,response=0,owner={};
 vm.runInNewContext(main.slice(start,end),{createLocalSpeechSession:v=>{binding=v;return{};},organizations:{selectedId:'o'},ACTIVE_ORGANIZATION:'o',organizationPickerOpen:false,broadcastScope:()=>({owner}),broadcastGuard:{canProceed:()=>true,dialog:(_type,fn)=>fn(owner)},mall:()=>({isPaused:()=>false}),dialog:{showMessageBox:async(w,v)=>{a.equal(w,owner);options=v;return {response};}}});
 const v={text:phrase,sha256:hash,language:'English synthetic voice'};a.equal(await binding.confirm(owner,v),false);a.equal(options.defaultId,0);a.equal(options.cancelId,0);a.ok(options.detail.includes(phrase)&&options.detail.includes(hash));response=1;a.equal(await binding.confirm(owner,v),true);
 const n=session({confirm:async()=>false}),win={webContents:{mainFrame:{}}},event={sender:win.webContents,senderFrame:win.webContents.mainFrame};let handler,bridge;
 const i=main.indexOf("  ipcMain.handle('liminal2d:call', async (event, name, args, scope) => {"),j=main.indexOf('\n  });',i);
 vm.runInNewContext(main.slice(i,j+6),{api:n.s.actions,win,worlds:{activeId:'a'},ipcMain:{handle:(_c,fn)=>handler=fn}});
 vm.runInNewContext(preload,{require:()=>({contextBridge:{exposeInMainWorld:(_n,v)=>bridge=v},ipcRenderer:{invoke:(_ch,...args)=>handler(event,...args)}})});
 await a.rejects(bridge.call('localSpeechRun',input()));await a.rejects(bridge.scopedCall('wrong','localSpeechRun',input()));a.equal((await handler({sender:win.webContents,senderFrame:{}},'localSpeechRun',[input()],'a')).error,'Invalid sender.');
 a.equal((await bridge.scopedCall('a','localSpeechRun',input())).status,'unavailable');
});
test('normal quit barrier has no clean claim until the real unsettled speech child closes',async()=>{
 const c=fake(),n=session({launch:()=>c}),{createBroadcastShutdown,observeBroadcastCleanup}=require('../src/desktop/broadcast-shutdown');let waited=0,quit=0,warn=0,prevented=0;
 const barrier=createBroadcastShutdown({clear:n.s.clear,observe:()=>observeBroadcastCleanup(n.s),quit:()=>{quit++;},warn:async()=>{warn++;return false;},now:()=>waited*50,sleep:async()=>{waited++;c.finish();}});
 const p=n.s.actions.localSpeechRun(input());await tick();a.equal(n.s.observeCleanup().active,true);
 a.equal(barrier.beforeQuit({preventDefault(){prevented++;}}),false);a.equal((await p).status,'unavailable');await tick();a.equal(prevented,1);a.equal(waited,1);a.equal(quit,1);a.equal(warn,0);a.equal(n.s.observeCleanup().pending,false);
});
test('final descriptor verification cannot advance past changed world or monotonic render deadline',async()=>{
 for(const mode of ['world','deadline']){
  let current={organizationId:'o',worldId:'a',instance:{},owner:{}},now=0,checks=0,closed=0,launches=0;
  const s=createLocalSpeechSession({scope:()=>current,canProceed:()=>true,confirm:async()=>true,engine:()=> 'fixed',mono:()=>now,
   openText:()=>({fd:99,verify(){if(++checks===2){if(mode==='world')current={...current,worldId:'b'};else now=LIMIT.renderMs+1;}},close(){closed++;}}),
   launch:()=>{launches++;throw Error('must not dispatch');}});
  const v=await s.actions.localSpeechRun(input());a.equal(v.status,'unavailable');a.equal(checks,2);a.equal(closed,1);a.equal(launches,0);a.deepEqual(s.observeCleanup(),{active:false,pending:false,failed:false});
 }
});
