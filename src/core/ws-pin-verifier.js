'use strict';
// Read-only verification of the exact official registry-pinned package tree.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const pin=require('./runtime-ws-pin.json');
for(const row of Object.values(pin.files))Object.freeze(row);Object.freeze(pin.files);Object.freeze(pin);
const FILES=Object.freeze(Object.keys(pin.files).sort());
const fail=()=>{throw Error('Invalid or unapproved runtime dependency: expected exact pinned ws package bytes and MIT notice.');};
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

function verifyInstalledWs(appRoot){
  directory(appRoot);
  const root=path.join(appRoot,'node_modules','ws');exactTree(root);
  for(const rel of FILES)readPinned(root,rel);
  return path.join(root,'index.js');
}
module.exports={pin,FILES,fail,directory,exactTree,readPinned,verifyInstalledWs};
