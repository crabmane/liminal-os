import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';

const require=createRequire(import.meta.url);
const {RELEASES,METADATA_PATH,archiveName,readOfficialRelease,releaseView,verifyLocalArtifact,createUpdateCenter}=require('../src/core/system-update.js');
const {tempDir}=require('./tempdir.js');
const display=require('../src/core/display.js');
const v='0.49.0', current='0.48.0';
const bytes=Buffer.from('A real local checksum fixture, not an installer.');
const sha256=createHash('sha256').update(bytes).digest('hex');
const asset=(platform='linux',arch='x64')=>{
  const name=archiveName(v,platform,arch);
  return {name,size:bytes.length,browser_download_url:RELEASES+'/download/v'+v+'/'+name,state:'uploaded',digest:'sha256:'+sha256};
};
const namedAsset=name=>({...asset(),name,browser_download_url:RELEASES+'/download/v'+v+'/'+name});
const release=(assets=[asset()])=>({tag_name:'v'+v,html_url:RELEASES+'/tag/v'+v,draft:false,prerelease:false,
  published_at:'2026-12-24T05:00:00Z',body:'<img src="https://malicious.invalid" onerror="oops">\nReal notes.',assets});
const until=async(ok,label)=>{for(let i=0;i<400;i++){const x=ok();if(x)return x;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};

test('the city opens the offline Update Center and preserves access to Staff Tower', async () => {
  const city = await import('../src/core/city/index.mjs');
  const named = city.directory(city.DEFAULT_SEED);
  const target = id => city.opensOf(named.find(b => b.id === id)).panel;
  assert.equal(target('technology.network-operations'), 'updates');
  assert.equal(target('technology.diagnostics-lab'), 'maintenance');
  assert.equal(target('transit.relay-tower'), 'relay');
  assert.equal(target('agent.staff-tower'), 'staff');
  assert.equal(city.TYPES.network_operations.opens.panel, 'relay', 'other network centers keep their default');
});

test('latest release view selects exact official versioned Electron artifacts only on all supported targets',()=>{
  const targets=[['win32','x64','LIMINAL-OS-Closing-Shift-0.49.0-win-x64.zip'],['linux','x64','LIMINAL-OS-Closing-Shift-0.49.0-linux-x64.tar.gz'],['linux','arm64','LIMINAL-OS-Closing-Shift-0.49.0-linux-arm64.tar.gz'],['darwin','x64','LIMINAL-OS-0.49.0-macos-x64.zip'],['darwin','arm64','LIMINAL-OS-0.49.0-macos-arm64.zip']];
  const fixtures=release(targets.map(([p,a])=>asset(p,a)));
  for(const [p,a,name] of targets){
    assert.equal(archiveName(v,p,a),name);
    const result=releaseView(fixtures,current,p,a);
    assert.equal(result.status,'available');assert.equal(result.asset.name,name);
    assert.equal(result.asset.sha256,sha256);assert.equal(result.asset.bytes,bytes.length);
    assert.equal(result.asset.downloadUrl,RELEASES+'/download/v'+v+'/'+name);
  }
  assert.equal(archiveName(v,'win32','arm64'),null);
  assert.equal(releaseView(fixtures,current,'win32','arm64').status,'unsupported');
  assert.equal(releaseView(fixtures,'0.48.0-dev','linux','x64').status,'unsupported');
  assert.equal(releaseView(fixtures,v,'linux','x64').status,'current');
  assert.equal(releaseView(fixtures,'0.50.0','linux','x64').status,'ahead');
  assert.equal(releaseView(null,current,'linux','x64').status,'no-release');
  assert.equal(releaseView({...fixtures,prerelease:true},current,'linux','x64').status,'not-stable');
  assert.equal(releaseView({...fixtures,draft:true},current,'linux','x64').status,'not-stable');
  assert.equal(releaseView(release([]),current,'linux','x64').status,'no-package');
  assert.equal(releaseView(release([namedAsset('LIMINAL-OS-Godot-linux.x86_64.zip')]),current,'linux','x64').status,'no-package');
  assert.equal(releaseView(release([asset('linux','arm64')]),current,'linux','x64').status,'no-package');
  assert.equal(releaseView(release([{...asset(),digest:null}]),current,'linux','x64').status,'available-unverified');
  const malformed=[
    undefined,[],42,{}, {...fixtures,tag_name:'v0.49.0-beta'}, {...fixtures,tag_name:'v00.49.0'}, {...fixtures,tag_name:'v1.2.3/../../'},
    {...fixtures,html_url:'https://evil.invalid/'}, {...fixtures,published_at:null}, {...fixtures,assets:null},
    {...fixtures,assets:Array(101).fill(asset())},release([asset(),asset()]),release([{...asset(),digest:'md5:abc'}]),
    release([{...asset(),digest:'sha256:00'}]),release([{...asset(),state:'new'}]),release([{...asset(),size:0}]),
    release([{...asset(),size:4294967297}]),release([{...asset(),browser_download_url:'https://evil.invalid/download'}]),
  ];
  for(const raw of malformed){
    const x=releaseView(raw,current,'linux','x64');assert.equal(x.status,'invalid');assert.equal(x.asset,undefined);
  }
  // Exact end-of-input and all-entry validation, even for an unrelated asset.
  for(const tail of ['\n','\r','\r\n','\u2028','\u2029',' ','\t','\u0000']){
    const tag='v'+v+tail;
    assert.equal(releaseView({...fixtures,tag_name:tag,html_url:RELEASES+'/tag/'+tag},current,'linux','x64').status,'invalid');
    assert.equal(releaseView(fixtures,current+tail,'linux','x64').status,'unsupported');
    assert.equal(archiveName(v+tail,'linux','x64'),null);
    assert.equal(releaseView(release([{...asset(),digest:'sha256:'+sha256+tail}]),current,'linux','x64').status,'invalid');
    assert.equal(releaseView(release([asset(),namedAsset('unrelated.zip'+tail)]),current,'linux','x64').status,'invalid');
    assert.equal(releaseView(release([{...asset(),browser_download_url:asset().browser_download_url+tail}]),current,'linux','x64').status,'invalid');
  }
  assert.equal(releaseView({...fixtures,tag_name:v,html_url:RELEASES+'/tag/'+v},current,'linux','x64').status,'invalid','release tag needs exact v prefix');
  for(const falseName of ['../outside.zip','nested/file.zip','a\\b.zip','a%2fb.zip','a?b.zip','аrchive.zip']){
    assert.equal(releaseView(release([asset(),namedAsset(falseName)]),current,'linux','x64').status,'invalid');
  }
  for(const otherBad of [null,[],0,'asset',{}, {name:'other.zip'},
    {...namedAsset('other.zip'),size:-1},{...namedAsset('other.zip'),digest:'sha256:'+sha256+'\n'},
    {...namedAsset('other.zip'),browser_download_url:'https://evil.invalid/other.zip'},
    {...namedAsset('other.zip'),state:'new'},undefined]){
    assert.equal(releaseView(release([asset(),otherBad]),current,'linux','x64').status,'invalid');
    assert.equal(releaseView(release([otherBad]),current,'linux','x64').status,'invalid','malformed array cannot mean no-package');
  }
  const duplicate=namedAsset('SHA256SUMS.txt');
  assert.equal(releaseView(release([asset(),duplicate,duplicate]),current,'linux','x64').status,'invalid');
  assert.equal(releaseView(release([asset(),duplicate]),current,'linux','x64').status,'available');
  const control=releaseView({...release(),body:'bad\u202e text'+'x'.repeat(13000)},current,'linux','x64');
  assert.equal(control.notesTruncated,true);assert.ok(control.notes.length<=12000);assert.ok(!control.notes.includes('\u202e'));
});

function transport({statusCode=200,headers={},chunks=[],stall=false,abort=false}={}){
  const calls=[],states=[];
  function request(options,receive){
    calls.push(options);
    const req=new EventEmitter(), state={destroyed:false,bodySent:false,responseDestroyed:false};states.push(state);
    req.destroy=()=>{state.destroyed=true;};
    req.end=()=>queueMicrotask(()=>{
      if(stall)return;
      const res=new EventEmitter();
      Object.assign(res,{statusCode,headers,destroy(){state.responseDestroyed=true;}});
      receive(res);
      for(const c of chunks)if(!state.responseDestroyed)res.emit('data',Buffer.from(c));
      if(!state.responseDestroyed){if(abort)res.emit('aborted');else res.emit('end');}
    });
    return req;
  }
  return {request,calls,states};
}
test('only an actual release request leaves a single privacy-safe network entry, even on refusal or timeout',async t=>{
  const netLog=require('../src/core/net-log');
  const events=[];
  netLog.to(e=>events.push(e));
  t.after(()=>netLog.to(null));
  const center=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',confirmRelease:async()=>false});
  assert.deepEqual(await center.check(true),{status:"cancelled"});
  assert.equal(events.length,0);
  const send=opts=>readOfficialRelease({request:transport(opts).request,timeoutMs:30});
  await send({chunks:[JSON.stringify(release())]});
  await send({statusCode:404});
  await assert.rejects(send({statusCode:302}));
  await assert.rejects(send({statusCode:403}));
  await assert.rejects(send({stall:true}));
  assert.deepEqual(events.map(e=>[e.result,e.code]),[
    ['ok',null],['ok','HTTP_404'],['blocked','HTTP_302'],['refused','HTTP_403'],['failed','ERROR'],
  ]);
  for(const e of events){
    assert.equal(netLog.target(e.to),'api.github.com:443');
    assert.equal(e.by,'update-center');
    assert.equal(e.why,'update-check');
  }
  assert.doesNotMatch(JSON.stringify(events),/malicious|release|repos|tag_name|liminal-os|https:/i);
});

test('fixed HTTPS metadata request refuses redirects, enforces size and wall-clock limits, and distinguishes malformed JSON from no release',async()=>{
  const good=transport({chunks:[JSON.stringify(release())]});
  const raw=await readOfficialRelease({request:good.request});
  assert.equal(raw.tag_name,'v'+v);
  assert.equal(good.calls.length,1);
  const req=good.calls[0];
  assert.equal(req.hostname,'api.github.com');assert.equal(req.path,METADATA_PATH);assert.equal(req.method,'GET');assert.equal(req.port,443);assert.equal(req.agent,false);
  // Simulate an insecure ambient TLS default in this fake transport only. The
  // request's explicit setting must win; do not modify the test process's real
  // TLS environment or make a network request.
  const ambientRejectUnauthorized=false;
  assert.equal(req.rejectUnauthorized??ambientRejectUnauthorized,true);
  assert.equal(req.rejectUnauthorized,true);
  assert.deepEqual(Object.keys(req.headers).sort(),['Accept','Accept-Encoding','User-Agent']);
  assert.equal(req.headers.Authorization,undefined);assert.equal(req.headers.Cookie,undefined);
  const absent=transport({statusCode:404});assert.equal(await readOfficialRelease({request:absent.request}),null);
  const redirect=transport({statusCode:302,headers:{location:'https://evil.invalid/'},chunks:['evil']});
  await assert.rejects(readOfficialRelease({request:redirect.request}),e=>e.updateStatus==='redirect-refused');
  assert.equal(redirect.calls.length,1);assert.equal(redirect.states[0].destroyed,true);
  const over=transport({headers:{'content-length':'5000'},chunks:['{}']});
  await assert.rejects(readOfficialRelease({request:over.request,maxBytes:40}),e=>e.updateStatus==='invalid');
  const invalidLength=transport({headers:{'content-length':'2\n'},chunks:['{}']});
  await assert.rejects(readOfficialRelease({request:invalidLength.request}),e=>e.updateStatus==='invalid');
  const actualOver=transport({chunks:['x'.repeat(30),'y'.repeat(30)]});
  await assert.rejects(readOfficialRelease({request:actualOver.request,maxBytes:40}),e=>e.updateStatus==='invalid');
  assert.equal(actualOver.states[0].responseDestroyed,true);
  const malformed=transport({chunks:['{broken']});
  await assert.rejects(readOfficialRelease({request:malformed.request}),e=>e.updateStatus==='invalid');
  const empty=transport({chunks:['null']});
  await assert.rejects(readOfficialRelease({request:empty.request}),e=>e.updateStatus==='invalid');
  const truncated=transport({headers:{'content-length':'3'},chunks:['{}']});
  await assert.rejects(readOfficialRelease({request:truncated.request}),e=>e.updateStatus==='invalid');
  const aborted=transport({chunks:['{'],abort:true});
  await assert.rejects(readOfficialRelease({request:aborted.request}),/ended early/);
  const hung=transport({stall:true});
  await assert.rejects(readOfficialRelease({request:hung.request,timeoutMs:20}),/timed out/);
  assert.equal(hung.states[0].destroyed,true);
  const refused=transport({statusCode:403});
  await assert.rejects(readOfficialRelease({request:refused.request}),/not available/);
});

test('actual local archive checksum validates byte count and SHA-256 without extraction or path disclosure, rejecting wrong files and symbolic-link entries',async()=>{
  const dir=tempDir('system-update-local-'), expected=releaseView(release(),current,'linux','x64').asset;
  const f=path.join(dir,expected.name);
  fs.writeFileSync(f,bytes);
  const match=await verifyLocalArtifact(f,expected);
  assert.deepEqual(match,{status:'match',reason:null,sha256,bytes:bytes.length});
  assert.deepEqual(fs.readFileSync(f),bytes);
  assert.deepEqual(fs.readdirSync(dir),[expected.name],'no writes or extraction performed');
  assert.equal(JSON.stringify(match).includes(dir),false,'no paths returned');
  fs.writeFileSync(f,Buffer.alloc(bytes.length,1));
  const mismatch=await verifyLocalArtifact(f,expected);
  assert.equal(mismatch.status,'mismatch');assert.equal(mismatch.reason,'hash');
  fs.writeFileSync(f,bytes.subarray(0,3));
  assert.deepEqual(await verifyLocalArtifact(f,expected),{status:'mismatch',reason:'size'});
  const wrong=path.join(dir,'other.zip');fs.writeFileSync(wrong,bytes);
  assert.deepEqual(await verifyLocalArtifact(wrong,expected),{status:'wrong-file'});
  // Verify an actual file changed after reading its bytes is not accepted even
  // when the bytes read were the expected ones. The hook controls only when
  // the real local file changes; it never substitutes a hash or a read result.
  fs.writeFileSync(f,bytes);
  const realOpen=fs.promises.open;
  fs.promises.open=async(...args)=>{
    const fd=await realOpen(...args),read=fd.read.bind(fd);
    fd.read=async(...readArgs)=>{
      const result=await read(...readArgs);
      fs.appendFileSync(f,'changed during verification');
      return result;
    };
    return fd;
  };
  try{assert.deepEqual(await verifyLocalArtifact(f,expected),{status:'unsafe-file'});}
  finally{fs.promises.open=realOpen;}
  fs.rmSync(f);fs.mkdirSync(f);assert.deepEqual(await verifyLocalArtifact(f,expected),{status:'unsafe-file'});fs.rmdirSync(f);
  if(process.platform!=='win32'){
    fs.symlinkSync(wrong,f);
    assert.deepEqual(await verifyLocalArtifact(f,expected),{status:'unsafe-file'});
    fs.unlinkSync(f);
    // A hard link is still a regular file entry. A match describes the exact
    // checked bytes at that time, not proof of a unique inode or alias-free path.
    fs.linkSync(wrong,f);
    assert.equal((await verifyLocalArtifact(f,expected)).status,'match');
  }
  await assert.rejects(verifyLocalArtifact(wrong,{...expected,sha256:null}),/No verified release digest/);
  await assert.rejects(verifyLocalArtifact(wrong,{...expected,sha256:sha256+'\n'}),/No verified release digest/);
  await assert.rejects(verifyLocalArtifact(wrong,{...expected,name:'../'+expected.name}),/No verified release digest/);
});

test('main-owned service requires explicit operations and owns expiry, expected digest, exact filename, and status',async()=>{
  let calls=0,picks=0,clock=10000,raw=release(),selected=null;
  const root=tempDir('system-update-service-');
  const service=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',now:()=>clock,confirmRelease:async()=>true,fetchRelease:async()=>{calls++;return raw;},pickArchive:async(name)=>{picks++;assert.equal(name,asset().name);return selected;}});
  assert.equal(service.info().currentVersion,current);assert.equal(calls,0);
  await assert.rejects(service.check(false),/confirmation/);assert.equal(calls,0);
  await assert.rejects(service.verify('fake',true),/Check the current release/);assert.equal(picks,0);
  const checked=await service.check(true);assert.equal(checked.status,'available');assert.equal(calls,1);
  await assert.rejects(service.verify(checked.checkId,false),/Choose a local archive/);
  await assert.rejects(service.verify('wrong',true),/Check the current release/);
  assert.equal(picks,0);
  assert.equal((await service.verify(checked.checkId,true)).status,'cancelled');
  selected=path.join(root,checked.asset.name);fs.writeFileSync(selected,bytes);
  assert.equal((await service.verify(checked.checkId,true)).status,'match');
  await assert.rejects(service.check(true),/Wait/);
  clock+=3600001;
  await assert.rejects(service.verify(checked.checkId,true),/Check the current release/);
  clock+=4000;raw=release([{...asset(),digest:null}]);assert.equal((await service.check(true)).status,'available-unverified');
  await assert.rejects(service.verify(checked.checkId,true),/Check the current release/);
  clock+=4000;raw=null;assert.equal((await service.check(true)).status,'no-release');
  assert.equal(picks,2);
  const offline=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',confirmRelease:async()=>true,fetchRelease:async()=>{throw Error('network down');}});
  assert.equal((await offline.check(true)).status,'offline');
});
test('native confirmation is fail-closed, single-flight, and a renderer boolean never authorizes network alone',async()=>{
  let calls=0,prompts=0,clock=10000,answer;
  const fetchRelease=async()=>{calls++;return release();};
  const defaultService=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',fetchRelease});
  assert.equal((await defaultService.check(true)).status,'cancelled');assert.equal(calls,0);
  const service=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',now:()=>clock,fetchRelease,
    confirmRelease:()=>{prompts++;return new Promise(resolve=>{answer=resolve;});}});
  await assert.rejects(service.check(false),/confirmation/);assert.equal(prompts,0);
  const waiting=service.check(true);
  assert.equal(prompts,1);assert.equal(calls,0);
  await assert.rejects(service.check(true),/already running/);
  await assert.rejects(service.verify('fake',true),/already running/);
  answer(false);assert.equal((await waiting).status,'cancelled');assert.equal(calls,0);
  await assert.rejects(service.check(true),/Wait/);
  clock+=4000;const confirmed=service.check(true);answer(true);
  assert.equal((await confirmed).status,'available');assert.equal(calls,1);
  clock+=4000;const notBoolean=service.check(true);answer('yes');
  assert.equal((await notBoolean).status,'cancelled');assert.equal(calls,1);
  const failed=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',fetchRelease,confirmRelease:async()=>{throw Error('dialog failed');}});
  assert.equal((await failed.check(true)).status,'cancelled');assert.equal(calls,1);
});
test('actual Electron renderer route opens the Update Center without network, checks only on the button, shows literal metadata and verifies an actual selected local artifact',async t=>{
  keepGlobals(t,'window','document');
  const dir=tempDir('update-ui-'), chosen=path.join(dir,asset().name);
  fs.writeFileSync(chosen,bytes);
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  let calls=0,picks=0,now=10000,raw=release(),passive;
  const service=createUpdateCenter({currentVersion:current,platform:'linux',arch:'x64',now:()=>now,confirmRelease:async()=>true,fetchRelease:async()=>{calls++;return raw;},pickArchive:async()=>{picks++;return chosen;}});
  window.mall={
    call:async(name,...args)=>{
      if(name==='summary')return {worldId:'w',worldLabel:'Local',projects:[],receipts:[],jobs:[],events:[],paused:true};
      if(name==='displayGet')return {prefs:display.normalize()};
      if(name==='healthState')return {last:null,history:[]};
      if(name==='tmState')return {worldId:'w',world:'Local',list:[],history:[],settings:{every:'off',limitGB:2}};
      if(name==='updateInfo')return service.info();
      if(name==='updateCheck')return service.check(...args);
      if(name==='updateVerify')return service.verify(...args);
      throw Error('unexpected '+name);
    },
    onUpdate:fn=>{passive=fn;},onHarness:()=>{},
  };
  await import('../src/ui/app.mjs?system-update');
  const panel=document.getElementById('panel'),btn=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  document.getElementById('district-strip').querySelector('[data-district="midnight"]').click();
  btn('System Update Center').click();
  const update=await until(()=>panel.querySelector('.update-center'),'actual physical route');
  assert.equal(calls,0);assert.match(update.textContent,/Not checked yet/);
  btn('Check official GitHub release').click();
  await until(()=>btn('Choose downloaded archive and verify SHA-256'),'matching asset result');
  assert.equal(calls,1);
  assert.equal(panel.querySelector('[aria-label="Published SHA-256"]').value,sha256);
  assert.equal(panel.querySelector('[aria-label="Official archive download URL"]').value,asset().browser_download_url);
  assert.match(panel.querySelector('.update-release-notes').textContent,/<img src=/);
  assert.equal(panel.querySelector('.update-release-notes img'),null);
  await passive();
  assert.equal(panel.querySelector('.update-center'),update,'ordinary refresh does not lose checked asset');
  btn('Choose downloaded archive and verify SHA-256').click();
  await until(()=>panel.textContent.includes('SHA-256 and size match'),'actual hash verified');
  assert.equal(picks,1);assert.equal(calls,1);
  assert.match(panel.textContent,/not a publisher signature/);
  assert.deepEqual(fs.readFileSync(chosen),bytes);
  assert.ok(btn('Open Relay Tower for worker links'));
  btn('Open Maintenance').click();
  await until(()=>btn('System Update Center') && btn('Open Time Machine'),'maintenance includes both routes');
  btn('System Update Center').click();
  await until(()=>btn('Open Time Machine') && panel.querySelector('.update-center'),'maintenance returns to update center');
  btn('Open Time Machine').click();
  await until(()=>btn('Back up now'),'open the real backup panel without starting a backup');
  document.getElementById('desktop-open').click();
  const launch=await until(()=>panel.querySelector('[data-launch-app="updates"]'),'desktop app route');
  launch.click();await until(()=>panel.querySelector('.update-center'),'desktop opens actual Update Center');
  assert.equal(calls,1);
  raw=null;now+=4000;btn('Check official GitHub release').click();
  await until(()=>panel.textContent.includes('no public stable release'),'honest no-release state');
  assert.equal(btn('Choose downloaded archive and verify SHA-256'),undefined);
  assert.equal(calls,2);
  assert.equal(picks,1);assert.deepEqual(fs.readdirSync(dir),[asset().name]);
});
