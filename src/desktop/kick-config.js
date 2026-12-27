'use strict';
// A local owner chooses their registered Kick app JSON via a trusted native
// picker. No renderer path or credential, no discovery, no writes.
const fs=require('node:fs'),path=require('node:path');
const {TextDecoder}=require('node:util');
const {reflectsCredential}=require('../core/credential-reflection');
const MAX=16384,SCHEMA="liminal-kick-registered-app/1";
const refuse=()=>Error('The selected Kick registered app configuration was refused.');
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
const keys=(v,required)=>plain(v)&&Reflect.ownKeys(v).length===required.length&&required.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const client=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,128}$/.test(v);
const secret=v=>typeof v==='string'&&v.length>=16&&v.length<=2048&&/^[A-Za-z0-9._~+/-]+={0,2}$/.test(v);
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const sameFile=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&b.isFile()&&b.nlink===1n;
const stat=p=>fs.lstatSync(p,{bigint:true}),held=fd=>fs.fstatSync(fd,{bigint:true});
const flags=fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0);
function parseConfig(bytes){
  try{
    if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX)throw refuse();
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    if(text.charCodeAt(0)===0xfeff)throw refuse();
    const value=JSON.parse(text),stack=[];
    // JSON.parse silently keeps the last duplicate key; reject duplicates,
    // including escaped aliases, before extracting credentials.
    const scan=/"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:,]/g;let token;
    while((token=scan.exec(text))){
      const s=token[0];
      if(s==='{'||s==='['){stack.push(s==='{'?new Set():null);if(stack.length>8)throw refuse();}
      else if(s==='}'||s===']')stack.pop();
      else if(s[0]==='"'&&stack.at(-1) instanceof Set&&/^\s*:/.test(text.slice(scan.lastIndex))){
        const set=stack.at(-1),name=JSON.parse(s);if(set.has(name))throw refuse();set.add(name);
      }
    }
    // This is our explicit local credential schema, not an assumed or
    // fabricated Kick export format. No endpoint, bearer, URL or scope.
    if(!keys(value,['schema','client_id','client_secret','app_id'])||value.schema!==SCHEMA||
      !client(value.client_id)||!client(value.app_id)||!secret(value.client_secret)||
      [value.client_id,value.app_id,SCHEMA].some(v=>reflectsCredential(v,value.client_secret)))throw refuse();
    return {clientId:value.client_id,clientSecret:value.client_secret,appId:value.app_id};
  }catch{throw refuse();}
}
function readConfig(file){
  let fd,bytes;const dirs=[];
  try{
    if(typeof file!=='string'||file.length>4096||file.includes('\0')||!path.isAbsolute(file)||file.startsWith('\\\\')||path.normalize(file)!==file||path.extname(file).toLowerCase()!=='.json')throw refuse();
    // Hold each ancestor and open by descriptor on Linux. Other platforms
    // use canonical path + before/after descriptor/ancestor identity checks.
    const anchored=process.platform==='linux'&&fs.existsSync('/proc/self/fd');
    const root=path.parse(file).root,parts=path.relative(root,path.dirname(file)).split(path.sep).filter(Boolean);
    if(parts.length>64||(process.platform==='win32'&&path.relative(root,file).includes(':')))throw refuse();
    let current=root;
    for(const name of ['.',...parts]){
      current=path.resolve(current,name);
      const s=stat(current);if(!s.isDirectory()||s.isSymbolicLink()||fs.realpathSync(current)!==current)throw refuse();
      const d={path:current,s,fd:undefined};dirs.push(d);
      if(anchored){const target=dirs.length===1?current:path.join('/proc/self/fd',String(dirs.at(-2).fd),name);
        d.fd=fs.openSync(target,flags|(fs.constants.O_DIRECTORY||0));
        if(!held(d.fd).isDirectory()||!same(s,held(d.fd)))throw refuse();}
    }
    const verify=()=>{for(const d of dirs){const s=stat(d.path);if(!s.isDirectory()||!same(d.s,s)||fs.realpathSync(d.path)!==d.path||(anchored&&!same(s,held(d.fd))))throw refuse();}};
    verify();const before=stat(file);
    if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n||before.size<1n||before.size>BigInt(MAX)||fs.realpathSync(file)!==file)throw refuse();
    fd=fs.openSync(anchored?path.join('/proc/self/fd',String(dirs.at(-1).fd),path.basename(file)):file,flags);
    const opened=held(fd);
    if(!sameFile(before,opened)||!sameFile(opened,stat(file)))throw refuse();
    verify();bytes=Buffer.alloc(Number(opened.size));let n=0;
    while(n<bytes.length){const count=fs.readSync(fd,bytes,n,bytes.length-n,n);if(!count)throw refuse();n+=count;}
    if(!sameFile(opened,held(fd))||!sameFile(opened,stat(file)))throw refuse();verify();
    return parseConfig(bytes);
  }catch{throw refuse();}
  finally{bytes?.fill(0);let closeFailed=false;if(fd!==undefined)try{fs.closeSync(fd);}catch{closeFailed=true;}for(const d of dirs.reverse())if(d.fd!==undefined)try{fs.closeSync(d.fd);}catch{closeFailed=true;}if(closeFailed)throw refuse();}
}
module.exports={readConfig,parseConfig,SCHEMA,MAX};
