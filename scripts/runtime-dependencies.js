'use strict';
// Fixed runtime dependency staging and verification. Never copy node_modules
// generally or resolve an unknown version from Node's ambient search path.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{createRequire}=require('node:module');
const pin=require('./runtime-ws-pin.json');
for(const row of Object.values(pin.files))Object.freeze(row);Object.freeze(pin.files);Object.freeze(pin);
const FILES=Object.freeze(Object.keys(pin.files).sort()),DEPS=Object.freeze({ws:pin.version});
const fail=()=>{throw Error('Invalid or unapproved runtime dependency: expected exact pinned ws package bytes and MIT notice.');};
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
function declared(pkg){
  if(!plain(pkg)||[pkg.optionalDependencies,pkg.peerDependencies].some(x=>x!==undefined&&(!plain(x)||Object.keys(x).length)))return fail();
  if(pkg.dependencies===undefined||plain(pkg.dependencies)&&Object.keys(pkg.dependencies).length===0)return false; // older no-runtime-dependency packages
  if(!plain(pkg.dependencies)||Object.keys(pkg.dependencies).length!==1||pkg.dependencies.ws!==pin.version)return fail();
  return true;
}
function approvedLockRow(row){
  return plain(row)&&row.version===pin.version&&row.resolved===pin.resolved&&row.integrity===pin.integrity&&row.license===pin.license&&row.dev!==true&&!row.link&&
    !Object.keys(row.dependencies??{}).length&&!Object.keys(row.optionalDependencies??{}).length;
}
function checkLock(pkg,lock){
  const wants=declared(pkg),packages=lock?.packages;
  if(!plain(packages))return fail();
  if(declared(packages['']??{})!==wants)return fail();
  const prod=Object.entries(packages).filter(([k,row])=>k&&row?.dev!==true);
  // Existing fixtures/legacy no-dependency builders supplied only Electron
  // metadata; the release licence gate checks all remaining lock rows.
  if(wants&&(!approvedLockRow(packages['node_modules/ws'])||prod.some(([k])=>k!=='node_modules/ws')))return fail();
  if(!wants&&Object.hasOwn(packages,'')&&prod.length)return fail();
  if(!wants&&(Object.hasOwn(packages,'node_modules/ws')||Object.keys(packages).some(k=>k.endsWith('/node_modules/ws'))))return fail();
  return wants;
}
// Canonicalize only our own freshly created temporary directory, not an
// arbitrary supplied dependency or package path. macOS temp roots can have
// legitimate /var -> /private/var aliases.
function canonicalTemp(prefix){return fs.realpathSync(fs.mkdtempSync(prefix));}
function directory(p){
  try{
    const s=fs.lstatSync(p);
    if(!s.isDirectory()||s.isSymbolicLink()||fs.realpathSync(p)!==p)return fail();
  }catch{return fail();}
}
function exactTree(root){
  directory(root);
  const names=[];
  function walk(dir,prefix=''){
    directory(dir);
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const rel=prefix+entry.name,abs=path.join(dir,entry.name);
      if(entry.isDirectory()&&!entry.isSymbolicLink()){
        if(rel!=='lib')return fail();
        walk(abs,rel+'/');
      }else if(entry.isFile()&&!entry.isSymbolicLink()&&Object.hasOwn(pin.files,rel))names.push(rel);
      else return fail();
    }
  }
  walk(root);
  if(JSON.stringify(names.sort())!==JSON.stringify(FILES))return fail();
}
function readPinned(root,rel){
  const target=path.join(root,...rel.split('/')),expected=pin.files[rel];
  let fd;
  try{
    const before=fs.lstatSync(target,{bigint:true});
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size!==BigInt(expected.bytes)||fs.realpathSync(target)!==target)return fail();
    fd=fs.openSync(target,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
    const held=fs.fstatSync(fd,{bigint:true});
    const matches=s=>s.isFile()&&s.nlink===1n&&s.dev===before.dev&&s.ino===before.ino&&s.size===before.size&&s.mtimeNs===before.mtimeNs&&s.ctimeNs===before.ctimeNs;
    if(!matches(held))return fail();
    const bytes=Buffer.alloc(expected.bytes);let n=0;
    while(n<bytes.length){const read=fs.readSync(fd,bytes,n,bytes.length-n,n);if(read<1)return fail();n+=read;}
    if(!matches(fs.fstatSync(fd,{bigint:true}))||!matches(fs.lstatSync(target,{bigint:true}))||createHash('sha256').update(bytes).digest('hex')!==expected.sha256)return fail();
    return bytes;
  }catch{return fail();}
  finally{if(fd!==undefined)fs.closeSync(fd);}
}
function verifyRuntime(appRoot,pkg){
  directory(appRoot);
  const wants=declared(pkg??JSON.parse(fs.readFileSync(path.join(appRoot,'package.json'),'utf8'))),modules=path.join(appRoot,'node_modules');
  if(!wants){
    try{fs.lstatSync(modules);return fail();}catch(e){if(e.code==='ENOENT')return {packages:0,files:0};throw e;}
  }
  directory(modules);
  if(JSON.stringify(fs.readdirSync(modules).sort())!==JSON.stringify(['ws']))return fail();
  const root=path.join(modules,'ws');exactTree(root);
  for(const rel of FILES)readPinned(root,rel);
  // Resolve only after byte verification. No dependency code is executed by
  // the package verifier. Runtime tests exercise the actual module separately.
  const req=createRequire(path.join(appRoot,'package.json'));
  if(req.resolve('ws')!==path.join(root,'index.js')||req.resolve('ws/package.json')!==path.join(root,'package.json'))return fail();
  return {packages:1,files:FILES.length,version:pin.version};
}
function stageRuntime(projectRoot,appRoot,pkg,lock){
  if(!checkLock(pkg,lock))return {};
  const source=path.join(projectRoot,'node_modules','ws');exactTree(source);
  const dest=path.join(appRoot,'node_modules','ws');
  // All source bytes checked against official tarball-derived pins. Write
  // only those verified bytes; no optional/native peer or other user files.
  for(const rel of FILES){
    const bytes=readPinned(source,rel),target=path.join(dest,...rel.split('/'));
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,bytes,{flag:'wx',mode:0o644});
  }
  exactTree(source);verifyRuntime(appRoot,{dependencies:DEPS});
  return {dependencies:DEPS};
}
module.exports={pin,FILES,DEPS,declared,approvedLockRow,canonicalTemp,stageRuntime,verifyRuntime};
