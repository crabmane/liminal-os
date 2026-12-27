'use strict';
// Fixed runtime dependency staging and verification. Never copy node_modules
// generally or resolve an unknown version from Node's ambient search path.
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const {pin,FILES,fail,directory,exactTree,readPinned}=require('../src/core/ws-pin-verifier');
const DEPS=Object.freeze({ws:pin.version});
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
