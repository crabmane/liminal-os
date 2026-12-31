'use strict';
// Manual release discovery for the Electron edition. The only network destination
// is GitHub's public latest-release endpoint for this repository. No updater runs
// on startup, and nothing downloads, extracts, executes, writes or restarts an app.
// GitHub REST: https://docs.github.com/en/rest/releases/releases#get-the-latest-release
const https = require('node:https');
const netLog = require('./net-log');
const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');

const REPO = 'crabmane/liminal-os';
const RELEASES = 'https://github.com/'+REPO+'/releases';
const METADATA_PATH = '/repos/'+REPO+'/releases/latest';
const METADATA_MAX = 1024*1024;
const CHECK_TIMEOUT = 8000;
const ARCHIVE_MAX = 4*1024*1024*1024;
const VALID_FOR = 60*60*1000;
const CHECK_INTERVAL = 3000;
// Explicit character sets and a true end assertion: no newline, whitespace,
// Unicode lookalikes, extra separators or ambiguous filename characters.
const isSHA = v => typeof v==='string'&&v.length===64&&!/[^a-f0-9]/.test(v);
const isAssetName = v => typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,239}(?![\s\S])/.test(v);
const version = v => typeof v==='string' && /^(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})\.(?:0|[1-9][0-9]{0,5})(?![\s\S])/.test(v)?v.split('.').map(Number):null;
const compare = (a,b) => { for(let i=0;i<3;i++)if(a[i]!==b[i])return Math.sign(a[i]-b[i]);return 0; };
const invalid = () => Object.assign(Error('Invalid release response.'), {updateStatus:'invalid'});
const supported = (platform,arch) => platform==='win32'?arch==='x64':(platform==='linux'||platform==='darwin')&&['x64','arm64'].includes(arch);
function archiveName(v,platform,arch){
  if(!version(v)||!supported(platform,arch))return null;
  if(platform==='darwin')return 'LIMINAL-OS-'+v+'-macos-'+arch+'.zip';
  return 'LIMINAL-OS-Closing-Shift-'+v+'-'+(platform==='win32'?'win':'linux')+'-'+arch+(platform==='win32'?'.zip':'.tar.gz');
}

// A direct HTTPS request with no credential headers, external URLs, redirects,
// redirects to an asset CDN or retries. The wall-clock and byte caps cover slow
// trickles, stalled DNS/TLS, inaccurate/missing Content-Length and partial reads.
// The request override is test-only dependency injection, not a desktop action.
function readOfficialRelease({request=https.request,timeoutMs=CHECK_TIMEOUT,maxBytes=METADATA_MAX}={}){
  return new Promise((resolve,reject)=>{
    let req,res,done=false,received=0;
    const chunks=[], started=Date.now();
    const finish=(err,value)=>{
      if(done)return;done=true;clearTimeout(timer);
      const status=res?.statusCode;
      const result=!err?'ok':err.updateStatus==='redirect-refused'?'blocked':
        status===401||status===403?'refused':'failed';
      netLog.record({to:{host:'api.github.com',port:443},why:'update-check',by:'update-center',
        result,code:status&&status!==200?'HTTP_'+status:err?'ERROR':null,
        ms:Date.now()-started,bytesIn:received});
      if(err){res?.destroy();req?.destroy();reject(err);}
      else resolve(value);
    };
    const timer=setTimeout(()=>finish(Error('Release check timed out.')),timeoutMs);
    try{
      req=request({hostname:'api.github.com',port:443,path:METADATA_PATH,method:'GET',agent:false,
        // Release digests are only as trustworthy as the authenticated metadata.
        // Do not inherit an insecure ambient TLS default.
        rejectUnauthorized:true,
        headers:{Accept:'application/vnd.github+json','User-Agent':'LIMINAL-OS-manual-release-check','Accept-Encoding':'identity'},
      },r=>{
        res=r;
        r.on('error',()=>finish(Error('Release response failed.')));
        r.on('aborted',()=>finish(Error('Release response ended early.')));
        if(done){r.destroy();return;}
        if(r.statusCode===404){finish(null,null);r.destroy();return;}
        if(r.statusCode>=300&&r.statusCode<400){finish(Object.assign(Error('Release redirect refused.'),{updateStatus:'redirect-refused'}));return;}
        if(r.statusCode!==200){finish(Error('Release metadata was not available.'));return;}
        const length=r.headers?.['content-length'];
        if(length!==undefined&&(typeof length!=='string'||!/^[0-9]+(?![\s\S])/.test(length)||Number(length)>maxBytes)){
          finish(invalid());return;
        }
        r.on('data',chunk=>{
          if(done)return;
          received+=chunk.length;
          if(received>maxBytes){finish(invalid());return;}
          chunks.push(chunk);
        });
        r.on('end',()=>{
          if(done)return;
          try{
            if(length!==undefined&&Number(length)!==received)throw Error('Incomplete release response.');
            const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
            if(payload===null)throw Error('Empty release response.');
            finish(null,payload);
          }catch{finish(invalid());}
        });
        r.on('close',()=>{if(!done)finish(Error('Release response ended early.'));});
      });
      req.on('error',()=>finish(Error('Release check could not connect.')));
      req.end();
    }catch{finish(Error('Release check could not connect.'));}
  });
}

function validAssetRecord(a,tag){
  return !!a&&typeof a==='object'&&!Array.isArray(a)&&isAssetName(a.name)&&
    a.state==='uploaded'&&Number.isSafeInteger(a.size)&&a.size>=0&&a.size<=ARCHIVE_MAX&&
    a.browser_download_url===RELEASES+'/download/'+tag+'/'+a.name&&
    (a.digest==null||(typeof a.digest==='string'&&a.digest.startsWith('sha256:')&&isSHA(a.digest.slice(7))));
}
function releaseView(raw,currentVersion,platform,arch){
  if(!version(currentVersion)||!supported(platform,arch))return {status:'unsupported'};
  if(raw===null)return {status:'no-release'};
  const bad=()=>({status:'invalid'});
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.draft!=='boolean'||typeof raw.prerelease!=='boolean')return bad();
  if(raw.draft||raw.prerelease)return {status:'not-stable'};
  const tag=raw.tag_name;
  if(typeof tag!=='string'||!tag.startsWith('v')||!version(tag.slice(1)))return bad();
  const latest=tag.slice(1), page=RELEASES+'/tag/'+tag;
  if(raw.html_url!==page||typeof raw.published_at!=='string'||!Number.isFinite(Date.parse(raw.published_at))||
    !Array.isArray(raw.assets)||raw.assets.length>100||(raw.body!=null&&typeof raw.body!=='string'))return bad();
  // Never ignore malformed nonmatching entries. Only well-shaped, unique assets
  // under this exact release may enter a stable-release result.
  if(!Array.from(raw.assets).every(a=>validAssetRecord(a,tag))||
     new Set(raw.assets.map(a=>a.name)).size!==raw.assets.length)return bad();
  // Plain text only. Controls including bidi marks cannot spoof a warning header.
  const notes=(raw.body??'').slice(0,12000).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
  const basic={latest,page,notes,publishedAt:new Date(raw.published_at).toISOString(),notesTruncated:(raw.body??'').length>12000};
  const order=compare(version(latest),version(currentVersion));
  if(order<=0)return {...basic,status:order===0?'current':'ahead'};
  const name=archiveName(latest,platform,arch), matches=raw.assets.filter(a=>a.name===name);
  if(!matches.length)return {...basic,status:'no-package'};
  if(matches.length!==1)return bad();
  const a=matches[0], downloadUrl=RELEASES+'/download/'+tag+'/'+name;
  if(a.size<1)return bad();
  const sha256=a.digest?.slice(7)??null;
  return {...basic,status:sha256?'available':'available-unverified',asset:{name,bytes:a.size,downloadUrl,sha256}};
}

const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
// A bounded, read-only checksum of the exact archive the person picked. The
// expected hash and byte count come from the checked release, not the renderer.
// Verify open descriptor and directory entry before/after; refuse non-files,
// symbolic-link file entries, changing downloads and the wrong archive. A
// matching hash proves these bytes, not a unique inode or alias-free directory.
// Nothing is ever extracted.
async function verifyLocalArtifact(file,asset){
  if(!asset||!isAssetName(asset.name)||!isSHA(asset.sha256)||!Number.isSafeInteger(asset.bytes)||asset.bytes<1||asset.bytes>ARCHIVE_MAX)
    throw Error('No verified release digest is available.');
  if(typeof file!=='string'||path.basename(file)!==asset.name)return {status:'wrong-file'};
  const before=await fs.promises.lstat(file);
  if(!before.isFile()||before.isSymbolicLink())return {status:'unsafe-file'};
  if(before.size!==asset.bytes)return {status:'mismatch',reason:'size'};
  let fd;
  try{
    fd=await fs.promises.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
    const opened=await fd.stat();
    if(!opened.isFile()||!same(before,opened))return {status:'unsafe-file'};
    const hash=createHash('sha256'), buf=Buffer.allocUnsafe(1024*1024);
    let count=0;
    const start=Date.now();
    while(count<asset.bytes){
      if(Date.now()-start>120000)return {status:'verify-timeout'};
      const {bytesRead}=await fd.read(buf,0,Math.min(buf.length,asset.bytes-count),count);
      if(!bytesRead)return {status:'unsafe-file'};
      hash.update(buf.subarray(0,bytesRead));count+=bytesRead;
    }
    const after=await fd.stat(), named=await fs.promises.lstat(file);
    if(!after.isFile()||!named.isFile()||named.isSymbolicLink()||!same(opened,after)||!same(after,named))return {status:'unsafe-file'};
    const sha256=hash.digest('hex');
    return {status:sha256===asset.sha256?'match':'mismatch',reason:sha256===asset.sha256?null:'hash',sha256,bytes:count};
  }finally{await fd?.close();}
}

// Main-process authority for one explicit check and one explicit file selection.
// Opaque check IDs expire; the renderer cannot select a URL, path, digest or edition.
function createUpdateCenter({currentVersion,platform=process.platform,arch=process.arch,
  fetchRelease=readOfficialRelease,confirmRelease=async()=>false,pickArchive=async()=>null,now=Date.now}={}){
  let pending=null,busy=false,lastAt=null;
  const info=()=>({currentVersion:version(currentVersion)?currentVersion:null,platform,arch,
    supported:!!version(currentVersion)&&supported(platform,arch),officialReleases:RELEASES});
  async function check(approved){
    if(approved!==true)throw Error('Checking public GitHub release metadata requires your confirmation.');
    if(busy)throw Error('An update operation is already running.');
    if(lastAt!=null&&now()-lastAt<CHECK_INTERVAL)throw Error('Wait a few seconds before checking again.');
    pending=null;
    if(!info().supported)return {status:'unsupported'};
    busy=true;lastAt=now();
    try{
      // A renderer boolean only requests the main-owned confirmation. Nothing
      // contacts GitHub unless the owner expressly confirms this one request.
      let confirmed=false;
      try{confirmed=await confirmRelease()===true;}catch{}
      if(!confirmed)return {status:"cancelled"};
      let raw;
      try{raw=await fetchRelease();}catch(e){return {status:['invalid','redirect-refused'].includes(e?.updateStatus)?e.updateStatus:'offline'};}
      const view=releaseView(raw,currentVersion,platform,arch);
      if(view.status==='available'){
        const checkId=randomUUID();
        pending={checkId,expires:now()+VALID_FOR,asset:Object.freeze({...view.asset})};
        return {...view,checkId};
      }
      return view;
    }finally{busy=false;}
  }
  async function verify(checkId,approved){
    if(approved!==true)throw Error('Choose a local archive to verify first.');
    if(busy)throw Error('An update operation is already running.');
    if(!pending||typeof checkId!=='string'||checkId!==pending.checkId||now()>=pending.expires)
      throw Error('Check the current release again before verifying a local archive.');
    busy=true;
    try{
      let file;
      try{file=await pickArchive(pending.asset.name);}catch{return {status:'unreadable'};}
      if(file==null)return {status:'cancelled'};
      if(now()>=pending.expires)return {status:'expired'};
      try{return await verifyLocalArtifact(file,pending.asset);}
      catch{return {status:'unreadable'};}
    }finally{busy=false;}
  }
  return {info,check,verify};
}
module.exports={RELEASES,METADATA_PATH,archiveName,readOfficialRelease,releaseView,verifyLocalArtifact,createUpdateCenter};
