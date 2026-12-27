'use strict';
// A local user chooses the Google Desktop OAuth JSON via a trusted native
// picker. No renderer path or credential, no discovery, no writes.
const fs=require('node:fs'),path=require('node:path');
const {TextDecoder}=require('node:util');
const {reflectsCredential}=require('../core/credential-reflection');
const MAX=16384;
const refuse=()=>Error('The selected Google Desktop OAuth configuration was refused.');
const plain=v=>v&&Object.getPrototypeOf(v)===Object.prototype;
const keys=(v,required,optional=[])=>plain(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>[...required,...optional].includes(k));
const client=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{12,180}\.apps\.googleusercontent\.com$/.test(v);
const secret=v=>typeof v==='string'&&/^[A-Za-z0-9_.~+/=-]{16,4096}$/.test(v);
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
    if(!keys(value,['installed'])||!keys(value.installed,['client_id','auth_uri','token_uri','redirect_uris'],['project_id','auth_provider_x509_cert_url','client_secret']))throw refuse();
    const c=value.installed;
    if(!client(c.client_id)||!['https://accounts.google.com/o/oauth2/auth','https://accounts.google.com/o/oauth2/v2/auth'].includes(c.auth_uri)||c.token_uri!=='https://oauth2.googleapis.com/token'||
      !Array.isArray(c.redirect_uris)||c.redirect_uris.length!==1||!['http://localhost','http://127.0.0.1'].includes(c.redirect_uris[0])||
      (Object.hasOwn(c,'project_id')&&(typeof c.project_id!=='string'||!/^[a-z][a-z0-9-]{4,63}$/.test(c.project_id)))||
      (Object.hasOwn(c,'auth_provider_x509_cert_url')&&c.auth_provider_x509_cert_url!=='https://www.googleapis.com/oauth2/v1/certs')||
      (Object.hasOwn(c,'client_secret')&&(!secret(c.client_secret)||reflectsCredential(c.client_id,c.client_secret))))throw refuse();
    return {clientId:c.client_id,...(Object.hasOwn(c,'client_secret')?{clientSecret:c.client_secret}:{})};
  }catch{throw refuse();}
}
function readConfig(file){
  let fd,bytes;const dirs=[];
  try{
    if(typeof file!=='string'||!path.isAbsolute(file)||file.startsWith('\\\\')||path.normalize(file)!==file||path.extname(file).toLowerCase()!=='.json'||fs.realpathSync(file)!==file)throw refuse();
    // Hold each ancestor and open by descriptor on Linux. Other platforms
    // use canonical path + before/after descriptor/ancestor identity checks.
    const anchored=process.platform==='linux'&&fs.existsSync('/proc/self/fd');
    const root=path.parse(file).root,parts=path.relative(root,path.dirname(file)).split(path.sep).filter(Boolean);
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
    if(!before.isFile()||before.nlink!==1n||before.size<1n||before.size>BigInt(MAX))throw refuse();
    fd=fs.openSync(anchored?path.join('/proc/self/fd',String(dirs.at(-1).fd),path.basename(file)):file,flags);
    const opened=held(fd);
    if(!sameFile(before,opened)||!sameFile(opened,stat(file)))throw refuse();
    verify();bytes=Buffer.alloc(Number(opened.size));let n=0;
    while(n<bytes.length){const count=fs.readSync(fd,bytes,n,bytes.length-n,n);if(!count)throw refuse();n+=count;}
    if(!sameFile(opened,held(fd))||!sameFile(opened,stat(file)))throw refuse();verify();
    return parseConfig(bytes);
  }catch{throw refuse();}
  finally{bytes?.fill(0);if(fd!==undefined)fs.closeSync(fd);for(const d of dirs.reverse())if(d.fd!==undefined)fs.closeSync(d.fd);}
}
module.exports={readConfig,parseConfig};
