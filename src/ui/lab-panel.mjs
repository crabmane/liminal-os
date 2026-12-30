// Engineering Lab: each agent project's own Git repository and the checks agents may ask to run.
// Everything shown is read from the harness. Nothing here pushes or deploys: work leaves the
// colony only as a patch file you export and apply yourself. State lives at module scope because
// every action re-renders the panel.
import { place } from './studio-panel.mjs';
import { heardAs } from './names.mjs';
const RUN={running:'running',passed:'passed',failed:'failed',timeout:'ran out of time',cancelled:'stopped',error:'could not run',interrupted:'interrupted'};
const lab={projectId:'',diff:null,file:'',message:'',form:null,confirm:null,openRun:null};
const day=(ms)=>new Date(ms).toISOString().slice(0,16).replace('T',' ');
// What the harness leaves out of a commit for its size, each file by its name. Rounded up, as the harness does.
const NAMED=5, size=(n)=>n>=1073741824?Math.ceil(n/1073741824*100)/100+' GB':Math.ceil(n/1048576*10)/10+' MB';
const leftOut=(list)=>(list.length===1?'1 file is':list.length+' files are')+' too large for a commit and left out: '+list.slice(0,NAMED).map((f)=>place(f.path)+' ('+size(f.bytes)+')').join(', ')+(list.length>NAMED?' and '+(list.length-NAMED)+' more':'')+'.';

export function openLab(projectId){ if(typeof projectId==='string'){lab.projectId=projectId;lab.diff=null;lab.form=null;lab.confirm=null;lab.openRun=null;} }

export async function labPanel({call,act,say,node,button,row,text,box}){
  const out=node('div',null,{class:'engineering-lab'});
  out.append(text('Each agent project can keep its own Git repository inside its workspace. Agents read it with git_status, git_diff and git_log, and every commit they ask for waits for your approval. Checks are commands you define, such as a test run; agents can only ask to run one by name. Nothing is pushed or deployed: work leaves the colony as a patch file you export and apply in your own checkout.',true));
  const state=await call('harnessState');
  if(!state.projects.length){out.append(text('There are no agent projects yet. Add one in Command Mode first.',true));return out;}
  if(!state.projects.some((p)=>p.id===lab.projectId))lab.projectId=state.projects[0].id;
  const pick=(label,options,current,onPick)=>{
    const sel=node('select',null,{'aria-label':label});
    for(const [value,name] of options)sel.append(node('option',name,{value,selected:value===current}));
    sel.addEventListener('change',()=>onPick(sel.value));
    return sel;
  };
  const input=(label,value,onInput,attrs={})=>{
    const el=node('input',null,{type:'text','aria-label':label,value,maxlength:'200',placeholder:label,...attrs});
    el.addEventListener('input',()=>onInput(el.value));
    return el;
  };
  const body=node('div');
  out.append(row(pick('Lab project',state.projects.map((p)=>[p.id,p.name]),lab.projectId,(v)=>act(async()=>{openLab(v);}))),body);
  const v=await call('harnessLab',lab.projectId);
  body.replaceChildren(repoSection(v),checkSection(v),runSection(v));
  return out;

  function repoSection(v){
    const r=v.repo, s=node('section',null,{class:'lab-repo','data-repo':r.repo?'yes':'no'});
    s.append(node('h3','Repository'));
    if(!r.available){s.append(text('Git is not installed on this computer (or not on PATH). Install Git to use the repository tools; checks still work.',true));return s;}
    if(!r.repo){
      s.append(text('This project has no repository yet. Start one from what is in its workspace now, or copy in a local repository: the copy keeps no remote and runs no hooks, and the original is never changed.',true),
        row(button('Start a repository',()=>act(async()=>{await call('harnessRepoInit',lab.projectId);say('Repository started.');}),true),
          button('Copy in a local repository…',()=>act(async()=>{const x=await call('harnessRepoImport',lab.projectId);say(x?'Copied in on branch '+x.branch+'.'+(x.pointers?' '+x.pointers+' Git LFS file'+(x.pointers===1?' was left as a pointer file':'s were left as pointer files')+': the app runs no Git filters.':''):'Import cancelled.');}))));
      return s;
    }
    s.append(text('Branch '+(r.branch??'?')+' · '+r.commits+' commit'+(r.commits===1?'':'s')+' since it started'+(r.source?' · copied from '+r.source:''),true));
    if(!r.changes.length)s.append(text(r.nested?.length?'No other uncommitted changes.':r.tooBig?.length?'No uncommitted changes that a commit would take.':'No uncommitted changes.',true));
    else{
      const list=node('ul',null,{class:'lab-changes'});
      for(const c of r.changes)list.append(node('li',c.code+'  '+c.path,{'data-change':c.path}));
      if(r.more)list.append(node('li',r.more+' more'));
      s.append(node('h4','Uncommitted changes ('+(r.changes.length+r.more)+')'),list);
    }
    for(const f of r.nested??[])s.append(text(f+': nested repository, contents not checked',true));
    if(r.tooBig?.length)s.append(text(leftOut(r.tooBig)));
    s.append(row(input('Diff of one file (optional)',lab.file,(x)=>{lab.file=x;},{maxlength:'400',placeholder:'All files, or one path'}),
      button(lab.diff?'Hide diff':'Show diff',()=>act(async()=>{lab.diff=lab.diff?null:await call('harnessRepoDiff',lab.projectId,lab.file);}))));
    if(lab.diff?.tooBig?.length)s.append(text('Not in this diff: '+leftOut(lab.diff.tooBig)));
    if(lab.diff)s.append(lab.diff.empty?text(lab.diff.tooBig?.length?'Nothing else changed against the last commit.':'No changes against the last commit.',true):node('pre',lab.diff.stat+'\n\n'+lab.diff.text,{class:'lab-diff'}));
    const commit=button('Commit changes',()=>act(async()=>{const c=await call('harnessRepoCommit',lab.projectId,lab.message);lab.message='';lab.diff=null;say('Committed '+c.short+' ('+c.files+' file'+(c.files===1?'':'s')+').'+(c.tooBig?.length?' '+leftOut(c.tooBig):''));}),true,!r.changes.length||!lab.message.trim());
    s.append(row(input('Commit message',lab.message,(x)=>{lab.message=x;commit.disabled=!r.changes.length||!x.trim();},{maxlength:'500'}),commit));
    s.append(row(button('Export patch…',()=>act(async()=>{const x=await call('harnessPatchExport',lab.projectId);say(x?x.commits+' commit'+(x.commits===1?'':'s')+' exported'+(x.uncommitted?'; uncommitted changes are not in the patch.':'.'):'Export cancelled.');}),false,!r.commits),
      text(r.commits?'Apply it in your own checkout with git am.':'Commit something first; the patch holds the commits since the repository started.',true)));
    if(v.log.length){
      const log=node('ul',null,{class:'lab-log'});
      for(const c of v.log)log.append(node('li',c.short+' · '+day(c.at)+' · '+c.author+' · '+c.subject,{'data-commit':c.short}));
      s.append(node('h4','Recent commits'),log);
    }
    return s;
  }

  function checkSection(v){
    const s=node('section',null,{class:'lab-checks'});
    s.append(node('h3','Checks ('+v.checks.length+')'),
      text('A check runs as you, in the project folder, with a cleaned environment (no API keys or tokens) and a time limit. It is not a sandbox: only add commands you would run yourself. Adding or changing one asks you to confirm the exact command.',true));
    const list=node('ul',null,{class:'lab-check-list'});
    for(const c of v.checks){
      const li=node('li',null,{'data-check':c.name});
      li.append(node('strong',c.name),text(c.command+' · '+(c.ask?'agents ask you first':'agents run it without asking')+' · '+c.timeoutSeconds+' s'+(c.resolved?'':' · program not found on PATH'),true),
        text(c.lastRun?'Last run: '+RUN[c.lastRun.status]+(c.lastRun.exitCode!=null?' (exit '+c.lastRun.exitCode+')':'')+' · '+day(c.lastRun.startedAt):'Not run yet.',true),
        row(heardAs(button('Run now',()=>act(async()=>{const x=await call('harnessCheckRun',c.id);lab.openRun=x.id;say('Running “'+c.name+'”.');}),true),'Run now: '+c.name),
          heardAs(button('Edit',()=>act(async()=>{lab.form={id:c.id,name:c.name,program:c.program,args:c.args.join('\n'),timeout:String(c.timeoutSeconds),ask:c.ask};})),'Edit '+c.name),
          lab.confirm===c.id?button('Remove for good',()=>act(async()=>{await call('harnessCheckRemove',c.id);lab.confirm=null;say('Check removed.');}),true):
            heardAs(button('Remove',()=>act(async()=>{lab.confirm=c.id;})),'Remove '+c.name)));
      list.append(li);
    }
    if(!v.checks.length)s.append(text('No checks yet. A common first one is “test”, which the Build, test, commit workflow runs.',true));
    s.append(list,checkForm());
    return s;
  }

  function checkForm(){
    const f=lab.form??={id:null,name:'test',program:'npm',args:'test',timeout:'600',ask:true};
    const s=box(node('h4',f.id?'Change “'+f.name+'”':'Add a check'));
    s.setAttribute('data-check-form',f.id?'edit':'new');
    const ask=node('input',null,{type:'checkbox','aria-label':'Agents ask before each run',checked:f.ask});
    ask.addEventListener('change',()=>{f.ask=ask.checked;});
    const askLabel=node('label');askLabel.append(ask,document.createTextNode(' Agents must ask me before each run'));
    const args=node('textarea',null,{'aria-label':'Arguments, one per line',rows:'3',maxlength:'4200',placeholder:'Arguments, one per line'});
    args.value=f.args; args.addEventListener('input',()=>{f.args=args.value;});
    s.append(row(input('Check name',f.name,(x)=>{f.name=x;},{maxlength:'32',placeholder:'test'}),
        input('Program',f.program,(x)=>{f.program=x;},{maxlength:'64',placeholder:'npm, node, python, cargo…'}),
        input('Time limit in seconds',f.timeout,(x)=>{f.timeout=x;},{maxlength:'4',inputmode:'numeric'})),
      args,askLabel,
      text('Name the program only; it is found on your PATH, never in the project folder.',true),
      row(button(f.id?'Save changes…':'Add check…',()=>act(async()=>{
        const input={name:f.name.trim(),program:f.program.trim(),args:f.args.split('\n').map((a)=>a.trim()).filter(Boolean),timeoutSeconds:Number(f.timeout),ask:f.ask};
        const c=await call('harnessCheckSave',f.id,f.id?input:{projectId:lab.projectId,...input});
        if(c){lab.form=null;say((f.id?'Saved':'Added')+' “'+c.name+'”.');}else say('Nothing saved.');
      }),true),f.id?button('Cancel',()=>act(async()=>{lab.form=null;})):text('',true)));
    return s;
  }

  function runSection(v){
    const s=node('section',null,{class:'lab-runs'});
    s.append(node('h3','Recent check runs'));
    if(!v.runs.length){s.append(text('No runs yet.',true));return s;}
    const list=node('ul',null,{class:'lab-run-list'});
    // One check runs many times and only the newest are listed, so a run is named by its start and id.
    const runs=(r)=>r.name+' of '+new Date(r.startedAt).toLocaleString()+' ('+r.id.slice(0,6)+')';
    for(const r of v.runs){
      const li=node('li',null,{'data-run-status':r.status});
      li.append(text(r.name+' · '+RUN[r.status]+(r.exitCode!=null?' (exit '+r.exitCode+')':'')+' · '+day(r.startedAt)+' · started by '+(r.by==='user'?'you':r.by==='agent'?'an agent':'a workflow'),true),
        row(heardAs(button(lab.openRun===r.id?'Hide output':'Output',()=>act(async()=>{lab.openRun=lab.openRun===r.id?null:r.id;})),(lab.openRun===r.id?'Hide output of ':'Output of ')+runs(r)),
          r.status==='running'?heardAs(button('Stop',()=>act(async()=>{await call('harnessCheckCancel',r.id);say('Stopping “'+r.name+'”.');})),'Stop '+runs(r)):text('',true)));
      if(lab.openRun===r.id)li.append(node('pre',r.output||'(no output yet)',{class:'lab-output'}));
      list.append(li);
    }
    s.append(list);
    return s;
  }
}
