'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Ollama } = require('./ollama');

const leafPattern = /^docs\/[a-z][a-z0-9-]{0,60}\.md$/;
const titlePattern = /^# (Getting Started|Quick Start)\s*$/;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const validId = (x) => typeof x === 'string' && /^[a-f0-9-]{36}$/.test(x);
const DAY = 86400000;
// The same local wall-clock time some nights later, so a clock change does not shift a nightly series.
const nightAfter = (due, nights) => { const d = new Date(due); d.setDate(d.getDate() + nights); return d.getTime(); };

function readBounded(root, rel) {
  const file = path.join(root, rel);
  if (path.relative(root, fs.realpathSync(file)) !== rel.split('/').join(path.sep)) throw Error('The sample file was redirected.');
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.isSymbolicLink()) throw Error('Only regular sample files can be read.');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16384) throw Error('Sample files must be small and local.');
    const data = Buffer.alloc(16385);
    const n = fs.readSync(fd, data, 0, data.length, 0);
    if (n >= data.length) throw Error('Sample file exceeds 16 KB.');
    return new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, n));
  } finally { fs.closeSync(fd); }
}

function check(readme, docs) {
  return readme.split('\n').flatMap((line, i) => Array.from(
    line.matchAll(/(?<!!)\[[^\]\n]+\]\((docs\/[a-z][a-z0-9-]{0,60}\.md)\)/g),
    (m) => ({ line: i + 1, target: m[1], exists: Object.hasOwn(docs, m[1]), offset: m.index + m[0].lastIndexOf('(') + 1 })
  ));
}
function stage({ readme, docs, digest }, choice) {
  const before = check(readme, docs);
  const broken = before.filter((x) => !x.exists);
  const candidates = Object.keys(docs).filter((key) => titlePattern.test(docs[key].split('\n', 1)[0])).sort();
  const base = { digest, before, after: null, candidates, patch: null, proposed: null };
  if (broken.length !== 1 || !candidates.length) return { ...base, status: 'blocked' };
  if (choice != null && !candidates.includes(choice)) throw Error('That guide is not an approved candidate.');
  if (candidates.length > 1 && choice == null) return { ...base, status: 'choice' };

  const target = choice ?? candidates[0];
  const { line, target: missing, offset } = broken[0];
  const lines = readme.split('\n');
  const old = lines[line - 1];
  lines[line - 1] = old.slice(0, offset) + target + old.slice(offset + missing.length);
  const proposed = lines.join('\n');
  const after = check(proposed, docs);
  if (before.length !== after.length || after.some((x) => !x.exists) || readme === proposed) return { ...base, after, status: 'blocked' };
  const lead = line > 1 ? [' ' + lines[line - 2]] : [];
  const tail = line < lines.length - 1 ? [' ' + lines[line]] : [];
  const span = `${line - lead.length},${lead.length + tail.length + 1}`;
  const patch = ['diff --git a/README.md b/README.md', '--- a/README.md', '+++ b/README.md',
    `@@ -${span} +${span} @@`, ...lead, '-' + old, '+' + lines[line - 1], ...tail, ''].join('\n');
  return { ...base, after, proposed, patch, status: 'review' };
}

class Mall {
  constructor(profile, {now = Date.now, ollama = new Ollama()} = {}) {
    this.now = now; this.ollama = ollama; this.activeModel = null; this.closed = false;
    fs.mkdirSync(profile, { recursive: true });
    this.root = fs.realpathSync(profile);
    this.db = new DatabaseSync(path.join(this.root, 'mall.db'));
    try { this.#prepare(); } catch (e) { this.db.close(); throw e; } // a damaged file must stay movable on Windows
  }
  #prepare() {
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS runtime (id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL DEFAULT 0);
      INSERT OR IGNORE INTO runtime(id) VALUES (1);
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, label TEXT NOT NULL, mode TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        parent INTEGER UNIQUE REFERENCES receipts(id), choice TEXT, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL,
        project TEXT, receipt INTEGER REFERENCES receipts(id));
      CREATE TABLE IF NOT EXISTS night_jobs (
        id INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), fingerprint TEXT NOT NULL,
        due INTEGER NOT NULL, cutoff INTEGER NOT NULL, created INTEGER NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('queued','finished','cancelled','missed','blocked')),
        receipt INTEGER UNIQUE REFERENCES receipts(id), reason TEXT, series INTEGER
      );
      CREATE TABLE IF NOT EXISTS git_attestations (
        receipt INTEGER PRIMARY KEY REFERENCES receipts(id), evidence TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS night_jobs_due ON night_jobs(status,due,id);
      CREATE UNIQUE INDEX IF NOT EXISTS night_one_per_slot ON night_jobs(project,due) WHERE status IN ('queued','finished');
    `);
    // Profiles from before nightly series: series is the id of the first shift in a series, NULL for a one-time shift.
    if(!this.db.prepare('PRAGMA table_info(night_jobs)').all().some((column)=>column.name==='series'))
      this.db.exec('ALTER TABLE night_jobs ADD COLUMN series INTEGER');
  }
  close() { this.closed = true; this.activeModel?.abort(); this.db.close(); }
  events() { return this.db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 12').all(); }
  summary() {
    const receipts = this.db.prepare('SELECT id, project, parent, choice, payload FROM receipts ORDER BY id DESC LIMIT 40').all()
      .map(({ payload, ...r }) => {
        const { status, created, elapsedMs } = JSON.parse(payload);
        return { ...r, status, created, elapsedMs };
      });
    return {
      paused: !!this.db.prepare('SELECT paused FROM runtime WHERE id=1').get().paused,
      projects: this.db.prepare('SELECT * FROM projects ORDER BY created DESC, rowid DESC').all(),
      events: this.events(), receipts, jobs: this.jobs(),
    };
  }
  audit(kind, project = null, receipt = null) {
    this.db.prepare('INSERT INTO audit(at,kind,project,receipt) VALUES(?,?,?,?)').run(this.now(), kind, project, receipt);
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (err) { this.db.exec('ROLLBACK'); throw err; }
  }
  pause(paused) {
    if (typeof paused !== 'boolean') throw Error('Invalid dispatch state.');
    if(paused) this.activeModel?.abort();
    this.transaction(() => {
      const changes = this.db.prepare('UPDATE runtime SET paused=? WHERE id=1 AND paused<>?').run(Number(paused), Number(paused));
      if (changes.changes) this.audit(paused ? 'dispatch.paused' : 'dispatch.resumed');
    });
    return this.summary();
  }
  claim(mode) {
    if (!['single', 'two', 'varied'].includes(mode)) throw Error('Choose a supported sample.');
    if (this.db.prepare('SELECT COUNT(*) AS n FROM projects').get().n >= 12) throw Error('This slice can hold 12 sample projects. Use a fresh profile for more.');
    const id = randomUUID();
    const folder = path.join(this.root, id);
    fs.mkdirSync(folder);
    fs.mkdirSync(path.join(folder, 'docs'));
    const write = (name, text) => fs.writeFileSync(path.join(folder, name), text, { flag: 'wx' });
    const missing = mode === 'varied' ? 'docs/old-directory.md' : 'docs/start.md';
    const guide = mode === 'varied' ? 'docs/orientation.md' : 'docs/getting-started.md';
    write('README.md', '# Closing Shift\n\nThe service desk opens at 11.\n[Opening checklist](' + missing + ')\n');
    write(guide, '# Getting Started\n\nWalk from the atrium to the shop.\n');
    if (mode === 'varied') write('docs/repair-notes.md', '# Maintenance Notes\n\nFor the facilities team only.\n');
    if (mode === 'two') write('docs/quick-start.md', '# Quick Start\n\nOpen the directory to find Customer Service.\n');
    return this.transaction(() => {
      const label = mode === 'two' ? 'After Hours Annex' : mode === 'varied' ? 'Directory Workshop' : 'Relay Electronics';
      this.db.prepare('INSERT INTO projects(id,label,mode,created) VALUES(?,?,?,?)').run(id, label, mode, Date.now());
      this.audit('storefront.claimed', id);
      return this.project(id);
    });
  }
  project(id) {
    if (!validId(id)) throw Error('Invalid project.');
    const p = this.db.prepare('SELECT * FROM projects WHERE id=?').get(id);
    if (!p) throw Error('Unknown sample project.');
    return p;
  }
  snapshot(id) {
    this.project(id);
    const directory = path.join(this.root, id);
    if (fs.realpathSync(directory) !== directory) throw Error('The sample folder was redirected.');
    const docRoot = path.join(directory, 'docs');
    if (fs.realpathSync(docRoot) !== docRoot) throw Error('The guides folder was redirected.');
    const entries = fs.readdirSync(docRoot).sort();
    if (entries.length > 24) throw Error('Too many sample files.');
    const docs = Object.fromEntries(entries.map((x) => 'docs/' + x).filter((x) => leafPattern.test(x))
      .map((x) => [x, readBounded(directory, x)]));
    const readme = readBounded(directory, 'README.md');
    if (readme.includes('\r') || readme.includes('\0') || !readme.endsWith('\n')) throw Error('Expected a plain LF-terminated sample README.');
    return { readme, docs, digest: hash(JSON.stringify([id, readme, docs])) };
  }
  receipt(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw Error('Invalid receipt.');
    const row = this.db.prepare('SELECT id,project,parent,choice,payload FROM receipts WHERE id=?').get(id);
    if (!row) throw Error('Receipt not found.');
    const { payload, ...record } = row;
    const attestation=this.db.prepare('SELECT evidence FROM git_attestations WHERE receipt=?').get(id);
    return { ...record, ...JSON.parse(payload), ...(attestation?{worktree:JSON.parse(attestation.evidence)}:{}) };
  }

  verifyWorktree(receiptId,approved){
    this.assertApproved(approved);
    const r=this.receipt(receiptId);
    if(r.status!=='review'||!r.patch)throw Error('Choose a verified receipt with a patch.');
    const state=this.snapshot(r.project);
    if(state.digest!==r.digest)throw Error('The sample changed; run a new check before staging.');
    const staged=stage(state,r.choice??r.model?.target??null);
    if(staged.status!=='review'||staged.patch!==r.patch)throw Error('The current evidence does not match this patch.');
    const proof=require('./worktree').stageFixtureWorktree({readme:state.readme,docs:state.docs,
      patch:r.patch,proposed:staged.proposed,approved});
    return this.transaction(()=>{
      this.db.prepare('INSERT INTO git_attestations(receipt,evidence,at) VALUES(?,?,?) ON CONFLICT(receipt) DO UPDATE SET evidence=excluded.evidence,at=excluded.at')
        .run(r.id,JSON.stringify(proof),this.now());
      this.audit('worktree.verified',r.project,r.id);
      return this.receipt(r.id);
    });
  }
  assertApproved(approved) {
    if (approved !== true) throw Error('Review and approve the read-only scope first.');
    if (this.isPaused()) throw Error('Dispatch is stopped. Resume explicitly to start a rehearsal.');
  }
  isPaused() { return this.db.prepare('SELECT paused FROM runtime WHERE id=1').get().paused === 1; }

  run(id, approved, parentId = null, choice = null) {
    this.assertApproved(approved);
    const start = performance.now();
    const sample = this.snapshot(id);
    if (parentId !== null) {
      const parent = this.receipt(parentId);
      if (parent.status !== 'choice' || parent.project !== id || !parent.candidates.includes(choice)) throw Error('That choice does not match this receipt.');
      if (parent.digest !== sample.digest) throw Error('The sample changed. Start another check before choosing.');
      const existing = this.db.prepare('SELECT id,choice FROM receipts WHERE parent=?').get(parentId);
      if (existing) {
        if (existing.choice !== choice) throw Error('A different choice was already saved.');
        return this.receipt(existing.id);
      }
    } else if (choice !== null) throw Error('Use a waiting receipt to choose a guide.');

    return this.transaction(()=>this.saveReceipt(id, stage(sample,choice), start, {parentId,choice}));
  }

  runWorkflow(project,recipe){
    this.assertApproved(true);
    const started=performance.now(), state=this.snapshot(project);
    return this.transaction(()=>{
      const r=this.saveReceipt(project,stage(state,null),started,{mode:'workflow-offline'});
      const id=Number(this.db.prepare('INSERT INTO wf_runs(recipe,project,receipt,at) VALUES(?,?,?,?)')
        .run(recipe,project,r.id,this.now()).lastInsertRowid);
      this.audit('workflow.finished',project,r.id);
      return {runId:id,receipt:r};
    });
  }

  // Only the desktop graph runner calls this within its own SQLite transaction.
  saveGraphCheck(project,snapshot){
    this.assertApproved(true);
    return this.saveReceipt(project,stage(snapshot,null),performance.now(),{mode:'workflow-graph'});
  }

  // Caller commits the receipt, linked audit event and any schedule state together.
  saveReceipt(id, staged, start, {parentId=null,choice=null,mode='scripted-offline',model=null,jobId=null,note=null}={}) {
    const { proposed: _draft, ...evidence } = staged;
    const result = { ...evidence, created: this.now(),
      elapsedMs: Math.round((performance.now() - start) * 100) / 100, cloudUsd: 0, mode, model, jobId, note };
    const receiptId = Number(this.db.prepare('INSERT INTO receipts(project,parent,choice,payload) VALUES(?,?,?,?)')
      .run(id,parentId,choice,JSON.stringify(result)).lastInsertRowid);
    this.audit('check.' + result.status,id,receiptId);
    return this.receipt(receiptId);
  }

  async models(approved) {
    this.assertApproved(approved);
    return this.ollama.models();
  }

  async runModel(id, {model,approved,cloudDisabled}={}) {
    this.assertApproved(approved);
    if(cloudDisabled!==true) throw Error('Confirm Ollama cloud features are disabled first.');
    if(this.activeModel) throw Error('Another local-model check is running.');
    const start=performance.now(), sample=this.snapshot(id);
    const baseline=stage(sample,null);
    if(baseline.status!=='review') {
      // Deterministic safety gate: do not guess when two guides fit.
      return this.transaction(()=>this.saveReceipt(id,baseline,start,{
        note:'The independent checker could not select one guide. No model call was made.'}));
    }
    const controller=new AbortController();
    this.activeModel=controller;
    let proposal;
    try{
      proposal=await this.ollama.propose({
        model, missing:baseline.before.find((x)=>!x.exists).target,
        guides:Object.entries(sample.docs).map(([path,text])=>({path,heading:text.split('\n',1)[0].slice(0,140)})),
        signal:controller.signal,
      });
      if(this.closed || controller.signal.aborted || this.isPaused()) throw Error('The local model run was stopped.');
      if(this.snapshot(id).digest!==sample.digest) throw Error('The sample changed while the model was running.');
      const valid=baseline.candidates.includes(proposal.target);
      const staged=valid?stage(sample,proposal.target):{...baseline,patch:null,proposed:null,after:null,status:'blocked'};
      return this.transaction(()=>this.saveReceipt(id,staged,start,{mode:'local-ollama',model:proposal,
        note:valid?'Model choice independently verified. Patch staged in memory.':'Independent verification rejected the model choice. No patch was produced.'}));
    }catch(error){
      if(this.closed || controller.signal.aborted) throw Error('The local model run was stopped.');
      if(proposal) throw error; // A stale snapshot or failed persistence must not create another receipt.
      const reason=typeof error.message==='string'?error.message.slice(0,180):'Local model request failed.';
      const blocked={...baseline,patch:null,proposed:null,after:null,status:'blocked'};
      return this.transaction(()=>this.saveReceipt(id,blocked,start,{mode:'local-model-attempt',note:reason}));
    }finally{this.activeModel=null;}
  }

  // Every queued shift is listed, however old, so nothing waits to run unseen; history is the newest 30 rows.
  // night and nights place a shift in its series, counted over the whole series rather than the rows listed.
  jobs(){return this.db.prepare(`SELECT j.id,j.project,j.due,j.cutoff,j.created,j.status,j.receipt,j.reason,j.series,
      CASE WHEN j.series IS NULL THEN NULL ELSE (SELECT COUNT(*) FROM night_jobs s WHERE s.series=j.series AND s.due<=j.due) END AS night,
      CASE WHEN j.series IS NULL THEN NULL ELSE (SELECT COUNT(*) FROM night_jobs s WHERE s.series=j.series) END AS nights
    FROM night_jobs j
    WHERE j.status='queued' OR j.id IN (SELECT id FROM night_jobs WHERE status<>'queued' ORDER BY id DESC LIMIT 30)
    ORDER BY j.id DESC`).all();}

  // One approval queues one shift, or a nightly series of 2 to 7. Every night of a series is an ordinary
  // shift with the fingerprint taken at approval, so a missed, blocked or cancelled night never touches the others.
  schedule(id,{due,approved,nights=1}={}){
    this.assertApproved(approved);
    const now=this.now();
    if(!Number.isSafeInteger(due) || due<now+5000 || due>now+7*DAY) throw Error('Choose a start 5 seconds to 7 days from now.');
    if(!Number.isSafeInteger(nights) || nights<1 || nights>7) throw Error('Choose 1 to 7 nights.');
    const dues=Array.from({length:nights},(_,night)=>nightAfter(due,night));
    if(dues.at(-1)>now+7*DAY) throw Error('A nightly series must end within 7 days. Choose fewer nights or an earlier start.');
    const snapshot=this.snapshot(id);
    return this.transaction(()=>{
      const slot=this.db.prepare("SELECT id,series FROM night_jobs WHERE project=? AND due=? AND status IN ('queued','finished')");
      const taken=dues.map((night)=>slot.get(id,night));
      if(nights===1){
        if(taken[0]) return taken[0].id;
      }else if(taken.some(Boolean)){
        // Asking again for exactly the series that is already there changes nothing; any other overlap is refused whole.
        const series=taken[0]?.series??null;
        if(series!==null && taken.every((row)=>row?.series===series) &&
          this.db.prepare('SELECT COUNT(*) AS n FROM night_jobs WHERE series=?').get(series).n===nights) return series;
        throw Error('A Night Shift is already queued for one of those nights. Cancel it or choose another time.');
      }
      if(this.db.prepare("SELECT COUNT(*) AS n FROM night_jobs WHERE status='queued'").get().n+nights>12) throw Error('Night Shift is limited to 12 queued jobs.');
      const add=this.db.prepare("INSERT INTO night_jobs(project,fingerprint,due,cutoff,created,status,series) VALUES(?,?,?,?,?,'queued',?)");
      let first=null;
      for(const night of dues){
        const job=Number(add.run(id,snapshot.digest,night,night+15*60000,now,first).lastInsertRowid);
        first??=job;
      }
      if(nights>1) this.db.prepare('UPDATE night_jobs SET series=? WHERE id=?').run(first,first);
      this.audit(nights>1?'night.series.queued':'night.queued',id);
      return first;
    });
  }

  // Cancels every night of a series that has not dispatched yet. Returns how many were cancelled.
  cancelSeries(id){
    if(!Number.isSafeInteger(id)||id<1) throw Error('Invalid scheduled series.');
    return this.transaction(()=>{
      const queued=this.db.prepare("SELECT id,project FROM night_jobs WHERE series=? AND status='queued'").all(id);
      if(!queued.length)return 0;
      this.db.prepare("UPDATE night_jobs SET status='cancelled',reason='Cancelled before dispatch.' WHERE series=? AND status='queued'").run(id);
      this.audit('night.series.cancelled',queued[0].project);
      return queued.length;
    });
  }

  cancelJob(id){
    if(!Number.isSafeInteger(id)||id<1) throw Error('Invalid scheduled shift.');
    return this.transaction(()=>{
      const active=this.db.prepare("SELECT project FROM night_jobs WHERE id=? AND status='queued'").get(id);
      if(!active)return false;
      this.db.prepare("UPDATE night_jobs SET status='cancelled',reason='Cancelled before dispatch.' WHERE id=?").run(id);
      this.audit('night.cancelled',active.project);
      return true;
    });
  }

  tick(){
    const now=this.now();
    return this.transaction(()=>{
      const expired=this.db.prepare("SELECT id,project FROM night_jobs WHERE status='queued' AND cutoff<=?").all(now);
      for(const job of expired){
        this.db.prepare("UPDATE night_jobs SET status='missed',reason='The dispatch window closed.' WHERE id=?").run(job.id);
        this.audit('night.missed',job.project);
      }
      if(this.isPaused()) return null;
      const job=this.db.prepare("SELECT * FROM night_jobs WHERE status='queued' AND due<=? ORDER BY due,id LIMIT 1").get(now);
      if(!job)return null;
      const start=performance.now();
      let sample;
      try{sample=this.snapshot(job.project);}catch{ /* locally missing or invalid sample */ }
      if(!sample || sample.digest!==job.fingerprint){
        this.db.prepare("UPDATE night_jobs SET status='blocked',reason='The approved sample is unavailable or changed.' WHERE id=?").run(job.id);
        this.audit('night.blocked',job.project);
        return null;
      }
      const receipt=this.saveReceipt(job.project,stage(sample,null),start,{mode:'scheduled-offline',jobId:job.id});
      this.db.prepare("UPDATE night_jobs SET status='finished',receipt=? WHERE id=? AND status='queued'").run(receipt.id,job.id);
      this.audit('night.finished',job.project,receipt.id);
      return receipt;
    });
  }
}
module.exports = { Mall, check, stage };
