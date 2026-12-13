'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');

const DOC=/^docs\/[a-z][a-z0-9-]{0,60}\.md$/;
const RESERVED=/^docs\/(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.md$/;
const TITLE=/^# (Getting Started|Quick Start)\s*$/;
const sha=(text)=>createHash('sha256').update(text,'utf8').digest('hex');
const safeText=(text,max=16_384)=>typeof text==='string'&&Buffer.byteLength(text,'utf8')<=max&&!/[\u0000\r]/.test(text)
  &&Buffer.from(text,'utf8').toString('utf8')===text;

function checkedPlan({readme,docs,patch,proposed}){
  if(!safeText(readme)||!readme.endsWith('\n')||!safeText(proposed)||!safeText(patch,65_536)
    ||!docs||![null,Object.prototype].includes(Object.getPrototypeOf(docs))) throw Error('Invalid fixture text.');
  const keys=Object.keys(docs).sort();
  if(!keys.length||keys.length>16||keys.some(k=>!DOC.test(k)||RESERVED.test(k)||!safeText(docs[k])))
    throw Error('Only bounded local Markdown fixture guides are allowed.');
  const lines=readme.split('\n'), revised=proposed.split('\n');
  if(lines.length!==revised.length) throw Error('Only one verified README link may change.');
  const breaks=lines.flatMap((line,index)=>Array.from(
    line.matchAll(/(?<!!)\[[^\]\n]+\]\((docs\/[a-z][a-z0-9-]{0,60}\.md)\)/g),
    match=>({index,target:match[1],offset:match.index+match[0].lastIndexOf('(')+1})
  )).filter(m=>!Object.hasOwn(docs,m.target));
  if(breaks.length!==1) throw Error('Expected exactly one broken local Markdown link.');
  const {index,target,offset}=breaks[0];
  const old=lines[index];
  const candidate=keys.find(k=>TITLE.test(docs[k].split('\n',1)[0])&&revised[index]===old.slice(0,offset)+k+old.slice(offset+target.length));
  if(!candidate||lines.some((line,i)=>i!==index&&line!==revised[i])) throw Error('Only one verified README link may change.');
  const lead=index>0?[' '+lines[index-1]]:[];
  const tail=index<lines.length-2?[' '+lines[index+1]]:[];
  const span=(index+1-lead.length)+','+(lead.length+tail.length+1);
  const expected=['diff --git a/README.md b/README.md','--- a/README.md','+++ b/README.md',
    '@@ -'+span+' +'+span+' @@',...lead,'-'+old,'+'+revised[index],...tail,''].join('\n');
  if(patch!==expected) throw Error('Patch does not match the independently verified README repair.');
  return [['README.md',readme],...keys.map(k=>[k,docs[k]])];
}

function stageFixtureWorktree(input={}){
  if(input.approved!==true) throw Error('Approve creating the temporary Git worktree explicitly.');
  const files=checkedPlan(input);
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-fixture-git-'));
  let validated;
  try {
    const repo=path.join(base,'original');
    const work=path.join(base,'staged');
    const hooks=path.join(base,'empty-hooks');
    const empty=path.join(base,'empty-gitconfig');
    fs.mkdirSync(repo);fs.mkdirSync(hooks);fs.writeFileSync(empty,'',{flag:'wx'});
    const env={};
    for(const [key,value] of Object.entries(process.env)){
      if(/^(?:path|systemroot|windir|pathext)$/i.test(key)) env[key]=value;
    }
    Object.assign(env,{
      HOME:base,USERPROFILE:base,XDG_CONFIG_HOME:base,
      GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:empty,GIT_CONFIG_SYSTEM:empty,
      GIT_TERMINAL_PROMPT:'0',GIT_PROTOCOL_FROM_USER:'0',GIT_OPTIONAL_LOCKS:'0',
      GIT_AUTHOR_NAME:'Liminal Fixture',GIT_AUTHOR_EMAIL:'fixture@local.invalid',
      GIT_COMMITTER_NAME:'Liminal Fixture',GIT_COMMITTER_EMAIL:'fixture@local.invalid',
      LC_ALL:'C'
    });
    const git=(cwd,args,stage,stdin)=>{
      const result=spawnSync('git',[
        '-c','core.hooksPath='+hooks,
        '-c','core.autocrlf=false',
        '-c','core.safecrlf=false',
        '-c','commit.gpgsign=false',
        '-c','core.fsmonitor=false',
        '-c','protocol.allow=never',
        ...args
      ],{cwd,env,input:stdin,encoding:'utf8',windowsHide:true,shell:false,maxBuffer:262_144,timeout:10_000});
      if(result.error?.code==='ENOENT') throw Error('Git is unavailable. Install Git to use worktree staging.');
      if(result.error||result.status!==0) throw Error('Git fixture worktree could not '+stage+'.');
      return result.stdout;
    };
    const status=(cwd)=>git(cwd,['status','--porcelain=v1','-z','--untracked-files=all'],'check changed paths');
    const content=(cwd,relative)=>{
      const file=path.join(cwd,relative);
      if(!fs.lstatSync(file).isFile()||fs.lstatSync(file).isSymbolicLink()) throw Error('Fixture is not a regular file.');
      return fs.readFileSync(file);
    };
    fs.mkdirSync(path.join(repo,'docs'));
    for(const [relative,text] of files) fs.writeFileSync(path.join(repo,relative),text,{flag:'wx'});
    git(repo,['init','--quiet','--template=','.'],'initialize');
    git(repo,['add','--',...files.map(([relative])=>relative)],'record fixture paths');
    git(repo,['commit','--quiet','--no-verify','-m','Synthetic fixture baseline'],'record synthetic baseline');
    if(status(repo)!=='') throw Error('The original synthetic snapshot is not clean.');
    git(repo,['worktree','add','--quiet','--detach',work,'HEAD'],'create the private staging copy');
    if(status(work)!=='') throw Error('The staging copy is not clean.');
    git(work,['apply','--check','--whitespace=nowarn','-'],'validate the patch',input.patch);
    git(work,['apply','--whitespace=nowarn','-'],'apply the approved patch',input.patch);
    if(status(work)!==' M README.md\0') throw Error('Unexpected changed paths in the staging copy.');
    for(const [relative,text] of files){
      if(!content(repo,relative).equals(Buffer.from(text))) throw Error('Original fixture content changed.');
      const expected=relative==='README.md'?input.proposed:text;
      if(!content(work,relative).equals(Buffer.from(expected))) throw Error('Staged content did not match the approved result.');
    }
    if(status(repo)!=='') throw Error('The original synthetic snapshot changed.');
    git(repo,['worktree','remove','--force',work],'remove the temporary worktree');
    validated={engine:'git-worktree',changedPaths:['README.md'],originalUnchanged:true,
      cleanupComplete:true,stagedSha256:sha(input.proposed)};
  } finally {
    try { fs.rmSync(base,{recursive:true,force:true,maxRetries:3,retryDelay:70}); }
    catch { throw Error('The app could not remove its temporary Git worktree.'); }
  }
  return validated;
}

module.exports={stageFixtureWorktree};
