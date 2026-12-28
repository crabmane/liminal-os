'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),{createHash}=require('node:crypto');
const {runAudit,inspectSnapshot,parseResult,fixedTools,ARGS,REGISTRY,LIMIT}=require('../scripts/release-audit');
const root=path.resolve(__dirname,'..'),manifest=fs.readFileSync(path.join(root,'package.json')),lock=fs.readFileSync(path.join(root,'package-lock.json'));
const inspected=inspectSnapshot(manifest,lock),count=inspected.packages;
const sha=b=>createHash('sha256').update(b).digest('hex'),json=v=>Buffer.from(JSON.stringify(v,null,2)+'\n');
const git=process.platform==='win32'?'C:\\Program Files\\Git\\cmd\\git.exe':'/usr/bin/git';
const now=Date.UTC(2026,11,27,12,0,0);
function report(total=count){return {auditReportVersion:2,vulnerabilities:{},metadata:{vulnerabilities:{info:0,low:0,moderate:0,high:0,critical:0,total:0},dependencies:{...inspected.dependencies,total}}};}
const response=(v=report())=>({status:0,signal:null,stdout:Buffer.from(JSON.stringify(v))});
function fixture(t,{manifestBytes=manifest,lockBytes=lock}={}){
 const folder=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-audit-receipt-')));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const env={HOME:folder,USERPROFILE:folder,PATH:path.dirname(git),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:path.join(folder,'empty-gitconfig'),GIT_TERMINAL_PROMPT:'0'};
 fs.writeFileSync(env.GIT_CONFIG_GLOBAL,'');
 if(process.platform==='win32'){env.SystemRoot='C:\\Windows';env.WINDIR='C:\\Windows';}
 const command=(...args)=>cp.execFileSync(git,['--no-pager','--no-replace-objects','-C',folder,...args],{env,encoding:'utf8'});
 command('init','-q');fs.writeFileSync(path.join(folder,'package.json'),manifestBytes);fs.writeFileSync(path.join(folder,'package-lock.json'),lockBytes);
 command('add','package.json','package-lock.json');command('-c','user.name=synthetic fixture','-c','user.email=fixture@example.invalid','commit','-qm','public lock fixture');
 const privateConfig='//registry.example.invalid/:_authToken=SYNTHETIC_NOT_REAL_CREDENTIAL\nregistry=https://registry.example.invalid/\n';
 fs.writeFileSync(path.join(folder,'.npmrc'),privateConfig);
 const revision=command('rev-parse','HEAD').trim(),tools={node:process.execPath,cli:path.join(folder,'synthetic-npm-cli.js'),git,npmVersion:'11.21.3',nodeVersion:process.version};
 let requests=0,work=null,customGit=null;
 const run=({audit=()=>response(),gitHook=null}={})=>{
  customGit=gitHook;
  return runAudit({root:folder,tools,now:()=>now,run:(file,args,opts)=>{
   if(file===git){
    a.ok(args.includes('--no-replace-objects'));a.ok(args.includes('--no-pager'));a.equal(opts.env.GIT_TERMINAL_PROMPT,'0');a.equal(opts.env.GIT_NO_LAZY_FETCH,'1');a.equal(opts.env.GIT_ALLOW_PROTOCOL,'');a.equal(opts.env.GIT_OPTIONAL_LOCKS,'0');
    if(customGit)customGit(args,opts);
    return cp.spawnSync(file,args,opts);
   }
   a.equal(file,tools.node);requests++;work=path.dirname(opts.cwd);return audit(args,opts);
  }});
 };
 return {folder,command,revision,tools,run,requests:()=>requests,work:()=>work,privateConfig};
}
test('actual committed public lock inventory and strict canonical parser, no external calls',()=>{
 a.equal(count,Object.keys(JSON.parse(lock).packages).length-1);a.ok(count>0);
 const p=JSON.parse(manifest),l=JSON.parse(lock),keys=Object.keys(l.packages).filter(x=>x);
 for(const change of [
  x=>{x.packages[keys[0]].resolved='https://registry.example.invalid/tarball.tgz';},
  x=>{x.packages[keys[0]].resolved='https://u:p@registry.npmjs.org/tarball.tgz';},
  x=>{x.packages[keys[0]].resolved+='?x=1';},
  x=>{x.packages[keys[0]].version+='\n';},
  x=>{x.packages[keys[0]].integrity='sha512-bad';},
  x=>{x.packages[keys[0]].link=true;},
  x=>{x.packages['node_modules/../foreign']=x.packages[keys[0]];},
  x=>{x.packages[''].name='foreign';},
  x=>{x.packages[''].workspaces=['private'];},
  x=>{x.packages[''].devDependencies.electron='file:/private';},
  x=>{x.packages['node_modules/ws'].version='1.0.0';x.packages['node_modules/ws'].resolved=REGISTRY+'ws/-/ws-1.0.0.tgz';},
  x=>{x.packages[keys[0]].dependencies={bad:'git+https://external.invalid/repo'};},
  x=>{x.lockfileVersion=2;}
 ]){const x=structuredClone(l);change(x);a.throws(()=>inspectSnapshot(manifest,json(x)));}
 for(const mutate of [x=>{x.workspaces=['private'];},x=>{x.publishConfig={registry:'https://other.invalid'};},x=>{x.dependencies.ws='file:/private';},x=>{x.overrides.linkedom.htmlparser2='git+https://external.invalid';}]){const x=structuredClone(p);mutate(x);a.throws(()=>inspectSnapshot(json(x),lock));}
 a.throws(()=>inspectSnapshot(manifest,Buffer.from(lock.toString().replace('"name":','"name":"duplicate","name":'))));
 a.throws(()=>inspectSnapshot(manifest,Buffer.concat([lock,Buffer.from(' ')])));a.throws(()=>inspectSnapshot(manifest,Buffer.alloc(LIMIT.lock+1,65)));
});
test('real local Git + exact isolated npm wire: no inherited credentials/config, exact revision/hashes, stdout receipt only via fixture',t=>{
 const f=fixture(t);const saved=Object.fromEntries(['NPM_TOKEN','NODE_AUTH_TOKEN','NPM_CONFIG_REGISTRY','HTTPS_PROXY','NODE_OPTIONS'].map(k=>[k,process.env[k]]));
 for(const k of Object.keys(saved))process.env[k]='SYNTHETIC_PRIVATE_ENV';
 t.after(()=>{for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 const receipt=f.run({audit:(args,opts)=>{
  a.deepEqual(args.slice(0,1+ARGS.length),[f.tools.cli,...ARGS]);
  for(const flag of ['--include=prod','--include=dev','--include=optional','--include=peer','--audit-level=low','--package-lock-only=true','--ignore-scripts=true','--registry='+REGISTRY,'--strict-ssl=true'])a.ok(args.includes(flag));
  a.ok(!args.includes('fix')&&!args.some(x=>x.startsWith('--omit')));
  a.equal(opts.shell,false);a.equal(opts.timeout,120000);a.equal(opts.maxBuffer,8*1024*1024);a.deepEqual(opts.stdio,['ignore','pipe','pipe']);
  for(const k of Object.keys(saved))a.equal(Object.hasOwn(opts.env,k),false);
  a.deepEqual(fs.readdirSync(opts.cwd).sort(),['package-lock.json','package.json']);
  a.deepEqual(fs.readFileSync(path.join(opts.cwd,'package.json')),manifest);a.deepEqual(fs.readFileSync(path.join(opts.cwd,'package-lock.json')),lock);
  for(const flag of ['--userconfig=','--globalconfig=']){const config=args.find(x=>x.startsWith(flag)).slice(flag.length);a.equal(fs.readFileSync(config).length,0);a.ok(config.startsWith(path.dirname(opts.cwd)+path.sep));}
  a.ok(opts.env.HOME.startsWith(path.dirname(opts.cwd)+path.sep));a.deepEqual(fs.readdirSync(opts.env.HOME),[]);
  a.equal(fs.existsSync(path.join(opts.cwd,'.npmrc')),false);a.equal(fs.existsSync(path.join(opts.cwd,'node_modules')),false);
  return response();
 }});
 a.equal(f.requests(),1);a.equal(fs.existsSync(f.work()),false);a.equal(fs.readFileSync(path.join(f.folder,'.npmrc'),'utf8'),f.privateConfig);
 a.deepEqual(receipt,{schema:'liminal-npm-audit/1',status:'zero-reported-vulnerabilities',revision:f.revision,packageSha256:sha(manifest),lockSha256:sha(lock),registry:REGISTRY,lockPackages:count,lockDependencies:inspected.dependencies,
  reportedDependencies:report().metadata.dependencies,reportedVulnerabilities:report().metadata.vulnerabilities,npmVersion:'11.21.3',nodeVersion:process.version,observedAtUTC:new Date(now).toISOString()});
 a.ok(!JSON.stringify(receipt).includes(f.folder));a.ok(!JSON.stringify(receipt).includes('SYNTHETIC_PRIVATE_ENV'));
});
test('strict audit output coverage, malformed/unknown/finding/timeout and accessors refuse',()=>{
 let traps=0;
 for(const v of [
  response(report(count-1)),response(report(count+1)),response({...report(),unexpected:true}),
  {...response(),status:1},{...response(),error:Object.assign(Error('synthetic timeout'),{code:'ETIMEDOUT'})},
  {...response(),signal:'SIGTERM'}, {...response(),stdout:Buffer.alloc(LIMIT.output+1,65)},
  {...response(),stdout:Buffer.from([0xff])}, {...response(),stdout:Buffer.from('{"unknown":true}')},
  new Proxy(response(),{get(){traps++;return 0;}}),
  {...response(),stdout:new Proxy(response().stdout,{getPrototypeOf(){traps++;return Buffer.prototype;}})},
  {...response(),stdout:Buffer.from(new SharedArrayBuffer(512))},
  {status:0,signal:null,get stdout(){traps++;return response().stdout;}},
  {status:0,signal:null,stdout:response().stdout,get error(){traps++;return null;}}
 ])a.throws(()=>parseResult(v,count));a.equal(traps,0);
 const finding=report();finding.metadata.vulnerabilities.high=1;finding.metadata.vulnerabilities.total=1;finding.vulnerabilities.synthetic={severity:'high'};a.throws(()=>parseResult(response(finding),count));
 const duplicate=response();duplicate.stdout=Buffer.from(duplicate.stdout.toString().replace('"high":0','"high":1,"high":0'));a.throws(()=>parseResult(duplicate,count));
 const raw=response().stdout,shared=Buffer.from(new SharedArrayBuffer(raw.length));raw.copy(shared);a.throws(()=>parseResult({...response(),stdout:shared},count));
 a.equal(parseResult(response(),count).dependencies.total,count);
 const wrong=report();wrong.metadata.dependencies.dev--;wrong.metadata.dependencies.prod++;a.throws(()=>parseResult(response(wrong),inspected.dependencies));
});
test('committed mismatched, symlinked, hardlinked or non-public lock/config refusal before injected npm launch',t=>{
 const changed=fixture(t);fs.appendFileSync(path.join(changed.folder,'package-lock.json'),' ');a.throws(()=>changed.run());a.equal(changed.requests(),0);
 const linked=fixture(t),p=path.join(linked.folder,'package-lock.json'),alias=path.join(linked.folder,'alias.json');fs.renameSync(p,alias);
 try{fs.symlinkSync(alias,p);a.throws(()=>linked.run());a.equal(linked.requests(),0);fs.unlinkSync(p);}
 catch(e){if(process.platform!=='win32'||!['EPERM','EACCES'].includes(e.code))throw e;}
 fs.linkSync(alias,p);a.throws(()=>linked.run());a.equal(linked.requests(),0);
 const invalid=JSON.parse(lock);invalid.packages['node_modules/ws'].resolved='https://other.invalid/ws.tgz';const foreign=fixture(t,{lockBytes:json(invalid)});a.throws(()=>foreign.run());a.equal(foreign.requests(),0);
 const altered=fixture(t);a.throws(()=>altered.run({gitHook:(_args,opts)=>{
  const dir=path.dirname(opts.env.GIT_CONFIG_GLOBAL);fs.writeFileSync(path.join(dir,'user.npmrc'),'registry=https://other.invalid/\n');
 }}));a.equal(altered.requests(),0);
});
test('real Git HEAD, selected bytes/inode, copied bytes and empty config change during audit never emit receipt',t=>{
 for(const which of ['head','lock','same-bytes-new-inode','copy','config','project-npmrc']){
  const f=fixture(t);
  a.throws(()=>f.run({audit:(args,opts)=>{
   if(which==='head')f.command('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-qm','new revision');
   if(which==='lock')fs.appendFileSync(path.join(f.folder,'package-lock.json'),' ');
   if(which==='same-bytes-new-inode'){const p=path.join(f.folder,'package.json');fs.renameSync(p,p+'.old');fs.writeFileSync(p,manifest);}
   if(which==='copy')fs.appendFileSync(path.join(opts.cwd,'package-lock.json'),' ');
   if(which==='config')fs.writeFileSync(args.find(a=>a.startsWith('--globalconfig=')).slice('--globalconfig='.length),'registry=https://other.invalid/\n');
   if(which==='project-npmrc')fs.writeFileSync(path.join(opts.cwd,'.npmrc'),'registry=https://other.invalid/\n');
   return response();
  }}));
  a.equal(f.requests(),1);a.equal(fs.existsSync(f.work()),false);
 }
});
test('failed injected audit never emits receipt and always removes temporary environment',t=>{
 for(const v of [{...response(),status:1},{...response(),signal:'SIGTERM'},{...response(),error:{code:'ETIMEDOUT'}},response(report(count-1))]){
  const f=fixture(t);a.throws(()=>f.run({audit:()=>v}));a.equal(f.requests(),1);a.equal(fs.existsSync(f.work()),false);
 }
});
test('actual local bundled npm identity and virtual lock count, no audit call or registry request',async t=>{
 const node=fs.realpathSync(process.execPath),cli=process.platform==='win32'?path.join(path.dirname(node),'node_modules','npm','bin','npm-cli.js'):path.resolve(path.dirname(node),'../lib/node_modules/npm/bin/npm-cli.js');
 if(!fs.existsSync(cli)){t.skip('Standard bundled npm path unavailable');return;}
 const prior=process.env.npm_execpath;process.env.npm_execpath=cli;t.after(()=>{if(prior===undefined)delete process.env.npm_execpath;else process.env.npm_execpath=prior;});
 let tools;try{tools=fixedTools();}catch{t.skip('Supported standard bundled npm identity unavailable');return;}
 a.equal(tools.cli,cli);
 const Arborist=require(path.join(path.dirname(path.dirname(cli)),'node_modules','@npmcli','arborist'));
 // Actual local virtual lock parsing only. Never call audit(), reify(),
 // registry APIs or install methods in this test.
 const tree=await new Arborist({path:root,packageLock:true}).loadVirtual();a.equal(tree.inventory.size-1,count);
 const d={prod:0,dev:0,optional:0,peer:0,peerOptional:0,total:tree.inventory.size-1};for(const node of tree.inventory.values()){let prod=true;for(const k of ['dev','optional','peer','peerOptional'])if(node[k]){d[k]++;prod=false;}if(prod)d.prod++;}a.deepEqual(d,inspected.dependencies);
});

test('actual local partial clone missing blob cannot lazy fetch before npm; ordinary Git proof remains local and read-only',t=>{
 const f=fixture(t),folder=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'liminal-audit-partial-')));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const partial=path.join(folder,'partial'),env={HOME:folder,USERPROFILE:folder,PATH:path.dirname(git),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:path.join(folder,'empty-gitconfig'),GIT_TERMINAL_PROMPT:'0'};
 fs.writeFileSync(env.GIT_CONFIG_GLOBAL,'');if(process.platform==='win32'){env.SystemRoot='C:\\Windows';env.WINDIR='C:\\Windows';}
 f.command('config','uploadpack.allowFilter','true');
 const local=cp.spawnSync(git,['--no-pager','-c','protocol.file.allow=always','clone','--no-checkout','--filter=blob:none',require('node:url').pathToFileURL(f.folder).href,partial],{env,encoding:'utf8'});
 a.equal(local.status,0,local.stderr);
 fs.writeFileSync(path.join(partial,'package.json'),manifest);fs.writeFileSync(path.join(partial,'package-lock.json'),lock);
 const object=f.command('rev-parse',f.revision+':package.json').trim();
 const absent=()=>cp.spawnSync(git,['-C',partial,'cat-file','-e',object],{env:{...env,GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:''},encoding:'utf8'});
 a.notEqual(absent().status,0,'fixture must have a genuinely missing promised blob');
 let npm=0,reads=0;
 a.throws(()=>runAudit({root:partial,tools:f.tools,now:()=>now,run:(file,args,opts)=>{
  if(file!==git){npm++;return response();}
  a.equal(opts.env.GIT_ALLOW_PROTOCOL,'');a.equal(opts.env.GIT_NO_LAZY_FETCH,'1');if(args.includes('cat-file'))reads++;
  return cp.spawnSync(file,args,opts);
 }}));
 a.equal(npm,0);a.equal(reads,1);a.notEqual(absent().status,0,'proof must leave promised blob absent');
 const index=path.join(f.folder,'.git','index'),before=sha(fs.readFileSync(index)),file=path.join(f.folder,'package.json');
 fs.utimesSync(file,new Date('2020-01-01T00:00:00Z'),new Date('2020-01-01T00:00:00Z'));
 let early=0;const receipt=f.run({gitHook:(_args,opts)=>{a.equal(f.requests(),early);a.equal(sha(fs.readFileSync(index)),before);a.equal(opts.env.GIT_OPTIONAL_LOCKS,'0');},audit:()=>{a.equal(sha(fs.readFileSync(index)),before);early++;return response();}});
 a.equal(receipt.revision,f.revision);a.equal(f.requests(),1);a.equal(sha(fs.readFileSync(index)),before);
 const clean=cp.spawnSync(git,['-C',f.folder,'status','--porcelain','--untracked-files=no'],{env:{...env,GIT_OPTIONAL_LOCKS:'0',GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:''},encoding:'utf8'});
 a.equal(clean.status,0);a.equal(clean.stdout,'');a.equal(sha(fs.readFileSync(index)),before);
});

function findingReport(severity='high'){
 const r=report();
 r.vulnerabilities.ws={name:'ws',severity,isDirect:true,via:[{name:'ws',severity,title:'SYNTHETIC_PRIVATE_TEXT',url:'https://example.invalid/SYNTHETIC_PRIVATE_URI'}],effects:[],range:'<9.0.0',nodes:['node_modules/ws'],fixAvailable:false};
 r.metadata.vulnerabilities[severity]=1;r.metadata.vulnerabilities.total=1;return r;
}
const findingResponse=(r=findingReport(),status=1)=>({status,signal:null,stdout:json(r),stderr:Buffer.from('SYNTHETIC_PRIVATE_STDERR')});
test('recognized nonzero advisory report produces only aggregate closed-gate receipt after exact snapshot proof',t=>{
 for(const [severity,status] of [['high',1],['info',0]]){
  const f=fixture(t);
  let error;a.throws(()=>f.run({audit:()=>findingResponse(findingReport(severity),status)}),e=>{error=e;return /release gate remains closed/.test(e.message);});
  a.equal(error.receipt.schema,'liminal-npm-audit/1');a.equal(error.receipt.status,'reported-vulnerabilities');
  a.equal(error.receipt.revision,f.revision);a.equal(error.receipt.packageSha256,sha(manifest));a.equal(error.receipt.lockSha256,sha(lock));
  a.equal(error.receipt.reportedVulnerabilities[severity],1);a.equal(error.receipt.reportedVulnerabilities.total,1);
  a.deepEqual(error.receipt.reportedDependencies,inspected.dependencies);
  a.ok(!JSON.stringify(error.receipt).includes('SYNTHETIC_PRIVATE'));a.ok(!JSON.stringify(error.receipt).includes('node_modules'));
  a.equal(f.requests(),1);a.equal(fs.existsSync(f.work()),false);
 }
});
test('ambiguous finding reports and process/coverage errors never classify or emit receipts',t=>{
 const mutations=[
  r=>{r.metadata.dependencies.total--;},
  r=>{r.metadata.vulnerabilities.high=0;r.metadata.vulnerabilities.critical=1;},
  r=>{r.metadata.vulnerabilities.total=2;},
  r=>{r.vulnerabilities.ws.nodes=['node_modules/not-in-lock'];},
  r=>{r.vulnerabilities.ws.nodes=['node_modules/ws','node_modules/ws'];},
  r=>{r.vulnerabilities.ws.extra='unknown';},
  r=>{r.vulnerabilities.ws.severity='unknown';},
  r=>{r.vulnerabilities.ws.via=[];},
  r=>{r.error={code:'E503'};}
 ];
 const variants=mutations.map(m=>{const r=findingReport();m(r);return findingResponse(r);});
 variants.push(findingResponse(findingReport(),0),findingResponse(findingReport('info'),1),{...findingResponse(),signal:'SIGTERM'}, {...findingResponse(),error:{code:'ETIMEDOUT'}},
  {...findingResponse(),stdout:Buffer.from(json(findingReport()).toString().replace('"name": "ws",','"name": "ws", "name": "ws",'))},
  {...findingResponse(),stdout:Buffer.from(JSON.stringify(findingReport()))},
  {...findingResponse(),stdout:Buffer.from(JSON.stringify({error:{code:'E503'}}))});
 for(const v of variants){
  const f=fixture(t);a.throws(()=>f.run({audit:()=>v}),e=>!e.receipt);a.equal(f.requests(),1);a.equal(fs.existsSync(f.work()),false);
 }
});
test('valid finding report cannot bypass final snapshot or config check',t=>{
 for(const which of ['head','copy','config']){
  const f=fixture(t);
  a.throws(()=>f.run({audit:(args,opts)=>{
   if(which==='head')f.command('-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','--allow-empty','-qm','new revision');
   if(which==='copy')fs.appendFileSync(path.join(opts.cwd,'package-lock.json'),' ');
   if(which==='config')fs.writeFileSync(args.find(x=>x.startsWith('--globalconfig=')).slice('--globalconfig='.length),'changed');
   return findingResponse();
  }}),e=>!e.receipt);
  a.equal(fs.existsSync(f.work()),false);
 }
});
test('actual bundled npm JSON reporter and severity exit code, synthetic input only',t=>{
 const node=fs.realpathSync(process.execPath),cli=process.platform==='win32'?path.join(path.dirname(node),'node_modules','npm','bin','npm-cli.js'):path.resolve(path.dirname(node),'../lib/node_modules/npm/bin/npm-cli.js');
 const modulePath=path.join(path.dirname(path.dirname(cli)),'node_modules','npm-audit-report');
 if(!fs.existsSync(modulePath)){t.skip('Standard bundled npm audit reporter unavailable');return;}
 const npmReport=require(modulePath);
 for(const severity of ['info','high']){
  const f=fixture(t),data=findingReport(severity);
  data.vulnerabilities.ws.fixAvailable={name:'ws',version:'9.0.0',isSemVerMajor:true};
  const {report,exitCode}=npmReport(data,{reporter:'json',auditLevel:'low',indent:2});
  a.equal(exitCode,severity==='info'?0:1);
  a.throws(()=>f.run({audit:()=>({status:exitCode,signal:null,stdout:Buffer.from(report+'\n')})}),e=>e.receipt?.reportedVulnerabilities[severity]===1);
 }
});
