'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const os = require('node:os');
const {importSessionTranscript}=require('./session-import');

const ROLES = new Set(['Coordinator','Builder','Reviewer','Researcher']);
const STATES = { queued: ['active','blocked'], active: ['blocked','review'], blocked: ['queued','active'], review: ['active','done'], done: [] };
const binaries = ['claude','codex'];
const uuid = x => typeof x === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(x);
function clean(x, label, max=200) {
  if (typeof x !== 'string' || !x.trim() || x.trim().length > max || /[\x00-\x1f\x7f]/.test(x)) throw Error('Enter '+label+' (1–'+max+' characters).');
  return x.trim();
}
function input(x, keys) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some(k=>!keys.includes(k))) throw Error('Invalid staff desk action.');
}
class StaffDesk {
  constructor(profile, {project, receipt, receipts, now=Date.now, env=process.env, platform=process.platform, launch=spawn, timeout=2500}={}) {
    this.project = project;
    this.receipt = receipt;
    this.receipts = receipts;
    this.now = now;
    this.env = env;
    this.platform = platform;
    this.launch=launch; this.timeout=Math.min(3000,Math.max(10,timeout));
    fs.mkdirSync(profile,{recursive:true});
    this.root=fs.realpathSync(profile);
    this.db = new DatabaseSync(path.join(this.root,'staff.db'));
    this.db.exec(`
      PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS staff_profiles(
        id TEXT PRIMARY KEY, project TEXT NOT NULL, label TEXT NOT NULL COLLATE NOCASE,
        role TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(project,label)
      );
      CREATE TABLE IF NOT EXISTS staff_sessions(
        id TEXT PRIMARY KEY, project TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff_profiles(id),
        title TEXT NOT NULL, scope TEXT NOT NULL, receipt INTEGER NOT NULL, status TEXT NOT NULL
          CHECK(status IN ('queued','active','blocked','review','done')), created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS staff_history(
        id INTEGER PRIMARY KEY, session TEXT NOT NULL REFERENCES staff_sessions(id),
        at INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('assigned','status','handoff')),
        staff TEXT NOT NULL REFERENCES staff_profiles(id), status TEXT NOT NULL,
        receipt INTEGER NOT NULL, note TEXT NOT NULL, prior TEXT REFERENCES staff_profiles(id)
      );
      CREATE TABLE IF NOT EXISTS staff_trace_summaries(
        id INTEGER PRIMARY KEY, session TEXT NOT NULL REFERENCES staff_sessions(id),
        history INTEGER NOT NULL REFERENCES staff_history(id), imported INTEGER NOT NULL,
        aggregate TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS staff_trace_session ON staff_trace_summaries(session,id);
      CREATE INDEX IF NOT EXISTS staff_session_project ON staff_sessions(project,created);
      CREATE INDEX IF NOT EXISTS staff_history_session ON staff_history(session,id);
    `);
  }
  close(){this.db.close();}
  checkProject(id){
    if (!uuid(id) || typeof this.project!=='function' || !this.project(id)) throw Error('Choose an existing mall project.');
    return id;
  }
  checkStaff(project,id){
    const row=uuid(id) && this.db.prepare('SELECT id,label FROM staff_profiles WHERE project=? AND id=?').get(project,id);
    if (!row) throw Error('Choose a staff profile from this project.');
    return row;
  }
  checkReceipt(project,id){
    if (!Number.isSafeInteger(id)||id<1 || typeof this.receipt!=='function') throw Error('Choose an existing evidence receipt.');
    let receipt;
    try { receipt=this.receipt(id); } catch { throw Error('Choose an existing evidence receipt.'); }
    if(!receipt || receipt.project!==project) throw Error('Evidence must belong to this project.');
    return id;
  }
  tx(fn){
    this.db.exec('BEGIN IMMEDIATE');
    try { const value=fn(); this.db.exec('COMMIT'); return value; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  create(project,value){
    this.checkProject(project);
    input(value,['label','role']);
    const label=clean(value.label,'a profile name',44);
    if (!ROLES.has(value.role)) throw Error('Choose a staff role.');
    return this.tx(()=>{
      if(this.db.prepare('SELECT 1 FROM staff_profiles WHERE project=? AND label=?').get(project,label)) throw Error('That profile name is already used here.');
      if(this.db.prepare('SELECT count(*) AS n FROM staff_profiles WHERE project=?').get(project).n>=24) throw Error('This project already has 24 staff profiles.');
      const id=randomUUID();
      this.db.prepare('INSERT INTO staff_profiles VALUES(?,?,?,?,?)').run(id,project,label,value.role,this.now());
      return id;
    });
  }
  addHistory(session,kind,staff,status,receipt,note,prior=null){
    this.db.prepare('INSERT INTO staff_history(session,at,kind,staff,status,receipt,note,prior) VALUES(?,?,?,?,?,?,?,?)')
      .run(session,this.now(),kind,staff,status,receipt,note,prior);
  }
  assign(project,value){
    this.checkProject(project);
    input(value,['staff','title','scope','receipt']);
    const staff=this.checkStaff(project,value.staff).id;
    const title=clean(value.title,'a task title',72);
    const scope=clean(value.scope,'a bounded scope',240);
    const receipt=this.checkReceipt(project,value.receipt);
    return this.tx(()=>{
      if(this.db.prepare("SELECT count(*) AS n FROM staff_sessions WHERE project=? AND status<>'done'").get(project).n>=32)
        throw Error('Finish an open session before adding more.');
      const id=randomUUID();
      this.db.prepare("INSERT INTO staff_sessions VALUES(?,?,?,?,?,?,'queued',?)").run(id,project,staff,title,scope,receipt,this.now());
      this.addHistory(id,'assigned',staff,'queued',receipt,scope);
      return id;
    });
  }
  transition(project,value){
    this.checkProject(project);
    input(value,['session','expected','next','staff','note','receipt']);
    if(!uuid(value.session)||!Number.isSafeInteger(value.expected)||value.expected<1) throw Error('Choose a current session.');
    const note=clean(value.note,'a status or handoff note',240);
    return this.tx(()=>{
      const session=this.db.prepare('SELECT * FROM staff_sessions WHERE project=? AND id=?').get(project,value.session);
      if(!session) throw Error('Choose a session from this project.');
      const state=this.db.prepare('SELECT id FROM staff_history WHERE session=? ORDER BY id DESC LIMIT 1').get(session.id);
      if(state.id!==value.expected) throw Error('This session changed. Refresh before applying another update.');
      if(session.status==='done') throw Error('This session is closed.');
      const evidence=value.receipt==null?session.receipt:this.checkReceipt(project,value.receipt);
      if(value.next==='handoff'){
        const staff=this.checkStaff(project,value.staff).id;
        if(staff===session.staff) throw Error('Choose a different staff profile.');
        this.db.prepare("UPDATE staff_sessions SET staff=?,status='queued',receipt=? WHERE id=?").run(staff,evidence,session.id);
        this.addHistory(session.id,'handoff',staff,'queued',evidence,note,session.staff);
      }else{
        if(value.staff!=null || !STATES[session.status].includes(value.next)) throw Error('That status change does not follow the session workflow.');
        this.db.prepare('UPDATE staff_sessions SET status=?,receipt=? WHERE id=?').run(value.next,evidence,session.id);
        this.addHistory(session.id,'status',session.staff,value.next,evidence,note);
      }
      return session.id;
    });
  }
  checkTraceTarget(project,target){
    this.checkProject(project);
    input(target,['session','expected']);
    if(!uuid(target.session)||!Number.isSafeInteger(target.expected)||target.expected<1)throw Error('Choose a current staff session.');
    const row=this.db.prepare(`SELECT h.id FROM staff_sessions s JOIN staff_history h ON h.session=s.id
      WHERE s.project=? AND s.id=? ORDER BY h.id DESC LIMIT 1`).get(project,target.session);
    if(!row)throw Error('Choose a session from this project.');
    if(row.id!==target.expected)throw Error('This session changed. Refresh before attaching evidence.');
    if(this.db.prepare('SELECT count(*) AS n FROM staff_trace_summaries WHERE session=?').get(target.session).n>=12)
      throw Error('This session already has 12 transcript summaries.');
  }
  attachTrace(project,target,{pickedPath,approved,provider}={}){
    if(approved!==true)throw Error('Approve a metadata-only import first.');
    this.checkTraceTarget(project,target);
    const aggregate=importSessionTranscript(pickedPath,approved,provider);
    return this.tx(()=>{
      this.checkTraceTarget(project,target);
      this.db.prepare('INSERT INTO staff_trace_summaries(session,history,imported,aggregate) VALUES(?,?,?,?)')
        .run(target.session,target.expected,this.now(),JSON.stringify(aggregate));
      return aggregate;
    });
  }
  summary(project){
    if(project==null) return { profiles:[], sessions:[], receipts:[] };
    this.checkProject(project);
    const profiles=this.db.prepare('SELECT id,label,role FROM staff_profiles WHERE project=? ORDER BY created,rowid').all(project);
    const sessions=this.db.prepare("SELECT * FROM staff_sessions WHERE project=? ORDER BY status='done',created DESC,rowid DESC LIMIT 60").all(project)
      .map(s=>{
        const history=this.db.prepare('SELECT id,at,kind,staff,status,receipt,note,prior FROM staff_history WHERE session=? ORDER BY id DESC LIMIT 60').all(s.id);
        const traces=this.db.prepare('SELECT history,imported,aggregate FROM staff_trace_summaries WHERE session=? ORDER BY id DESC')
          .all(s.id).map(t=>({revision:t.history,at:t.imported,summary:JSON.parse(t.aggregate)}));
        return {...s,version:history[0].id,next:STATES[s.status],history:history.reverse(),traces};
      });
    const receipts=(this.receipts?.(project)??[]).filter(r=>r.project===project && Number.isSafeInteger(r.id)).slice(0,40).map(r=>({id:r.id,status:r.status}));
    return { profiles, sessions, receipts };
  }
  dirs(){
    const dirList=typeof this.env.PATH==='string'?this.env.PATH.split(path.delimiter).slice(0,128):[];
    return dirList.map(base=>base.replace(/^"(.*)"$/,'$1'))
      .filter(dir=>path.isAbsolute(dir) && !/^[/\\]{2}/.test(dir));
  }
  find(name,nativeOnly){
    const win=this.platform==='win32';
    const suffixes=win?(nativeOnly?['.exe']:['.exe','.cmd','.bat']):[''];
    for(const dir of this.dirs()) for(const suffix of suffixes){
      const candidate=path.join(dir,name+suffix);
      try{
        const link=fs.lstatSync(candidate);
        if(!link.isFile() && !link.isSymbolicLink())continue;
        if(!nativeOnly && (win || (link.mode&0o111)))return candidate;
        if(!nativeOnly)continue;
        const actual=fs.realpathSync(candidate);
        if(/^[/\\]{2}/.test(actual))continue;
        // Unix npm symlinks often target JS launchers. No scripts or shims
        // are executed by this diagnostic, even if they are on PATH.
        const fd=fs.openSync(actual,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)| (fs.constants.O_NONBLOCK||0));
        let eligible=false;
        try {
          const info=fs.fstatSync(fd);
          if(!info.isFile()||!win&&!(info.mode&0o111)||info.size<4)continue;
          const magic=Buffer.alloc(4);fs.readSync(fd,magic,0,4,0);
          const hex=magic.toString('hex');
          eligible=win?hex.startsWith('4d5a'):this.platform==='darwin'
            ? ['feedfacf','cffaedfe','cafebabe','bebafeca','cafebabf','bfbafeca'].includes(hex)
            : hex==='7f454c46';
        } finally{fs.closeSync(fd);}
        if(eligible)return actual;
      }catch{}
    }
    return null;
  }
  discover(){
    return binaries.map(name=>({name,found:!!this.find(name,false),diagnostic:!!this.find(name,true),mode:'path-only'}));
  }
  async diagnose(name,approved){
    if(!binaries.includes(name))throw Error('Unsupported local tool.');
    if(approved!==true)throw Error('Approve this fixed version command first.');
    const executable=this.find(name,true);
    if(!executable)throw Error('No eligible native executable on PATH. Shell and JavaScript shims are not run.');
    if(this.diagnosticActive)throw Error('A local version diagnostic is already active.');
    this.diagnosticActive=true;
    let cwd;
    try{
      cwd=fs.mkdtempSync(path.join(os.tmpdir(),'liminal-version-'));
      // Do not pass provider tokens, proxy configuration, or the parent PATH.
      const env={LANG:'C',LC_ALL:'C',NO_COLOR:'1',TERM:'dumb',CI:'1',DISABLE_TELEMETRY:'1',
        DISABLE_AUTOUPDATER:'1',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DO_NOT_TRACK:'1'};
      if(this.platform==='win32' && this.env.SystemRoot)env.SystemRoot=this.env.SystemRoot;
      env.HOME=cwd;env.USERPROFILE=cwd;env.XDG_CONFIG_HOME=cwd;env.CODEX_HOME=cwd;env.CLAUDE_CONFIG_DIR=cwd;
      env.TMPDIR=cwd;env.TEMP=cwd;env.TMP=cwd;
      const result=await new Promise(resolve=>{
        let child,settled=false,timer,output=Buffer.alloc(0),size=0;
        const finish=(status,stop=false,version=null)=>{
          if(settled)return;
          settled=true;clearTimeout(timer);
          if(stop){try{child?.kill('SIGKILL');}catch{}}
          resolve({name,status,version});
        };
        try{child=this.launch(executable,['--version'],{cwd,env,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});}
        catch{finish('unavailable');return;}
        timer=setTimeout(()=>finish('timed-out',true),this.timeout);
        const onData=(chunk,stdout)=>{
          if(settled)return;
          const bytes=Buffer.from(chunk);
          size+=bytes.length;
          if(size>2048){finish('output-limit',true);return;}
          if(stdout)output=Buffer.concat([output,bytes]);
        };
        child.stdout?.on('data',chunk=>onData(chunk,true));
        child.stderr?.on('data',chunk=>onData(chunk,false));
        child.once('error',()=>finish('unavailable'));
        child.once('close',code=>{
          const value=output.toString('utf8').trim();
          const match=value.match(/^(?:codex(?:-cli)? |claude(?:-code)? )?(\d{1,4}\.\d{1,4}\.\d{1,4}(?:[-+][a-z0-9.-]{1,32})?)(?: \(Claude Code\))?$/i);
          finish(code===0&&match?'version-reported':'unavailable',false,code===0&&match?match[1]:null);
        });
      });
      return result;
    } finally{this.diagnosticActive=false;if(cwd){try{fs.rmSync(cwd,{recursive:true,force:true});}catch{}}}
  }
}
// The same PATH search without a staff store, for the headless harness command line.
function findExecutable(name,nativeOnly,{env=process.env,platform=process.platform}={}){
  return StaffDesk.prototype.find.call({env,platform,dirs:StaffDesk.prototype.dirs},name,nativeOnly);
}
module.exports={StaffDesk,findExecutable};
