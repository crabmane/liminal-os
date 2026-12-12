'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { runHoldouts, policy:academyPolicy, fixtureDigest } = require('./academy');

const permissions = ['notes:read', 'template:read'];
const templates = Object.freeze([
  Object.freeze({id:'documentation-release', name:'Documentation Release', stages:['Inventory the current README links','Run Closing Shift in the project','Review the diff and independent checks','Record a local promotion decision']}),
  Object.freeze({id:'content-production', name:'Content Production', stages:['Write the production brief','Attach a real documentation handoff receipt','Record the handoff evaluation','Keep creative quality review manual']}),
  Object.freeze({id:'asset-handoff', name:'Asset Handoff', stages:['Write the asset list and usage notes','Attach a real documentation handoff receipt','Evaluate the verified link repair','Keep any build or asset validation manual']})
]);
for (const template of templates) Object.freeze(template.stages);
const allowAssets = /^([a-z][a-z0-9-]{0,39})\.(txt|md)$/;
const slug = /^[a-z][a-z0-9-]{0,49}$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const digestRE = /^[0-9a-f]{64}$/;
const verRE = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const bad = message => { throw Error(message); };
const checkId = (value, kind) => typeof value === 'string' && uuid.test(value) ? value : bad('Invalid '+kind+' ID.');
const checkNumber = value => Number.isSafeInteger(value) && value > 0 ? value : bad('Invalid receipt or evaluation ID.');
const whole = (v,k,c) => typeof v === 'string' && v.trim() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v) && Buffer.byteLength(v,'utf8') <= c ? v.trim() : bad('Invalid '+k+'.');
const exactKeys = (obj, keys) => obj && (Object.getPrototypeOf(obj)===Object.prototype || Object.getPrototypeOf(obj)===null) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const pairKeys = ['schema','id','version','name','description','permissions','assets'];
const byPath = (a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
function permissionSet(list) {
  if (!Array.isArray(list) || list.length > permissions.length || list.some(x=>!permissions.includes(x)) ||
    new Set(list).size !== list.length) bad('Unknown, duplicate or executable permission.');
  return [...list].sort();
}
function manifestOf(input) {
  if (typeof input === 'string') {
    if (Buffer.byteLength(input,'utf8')>32768) bad('Manifest too large.');
    try { input = JSON.parse(input); } catch { bad('Manifest JSON is invalid.'); }
  }
  if (!exactKeys(input,pairKeys) || input.schema!==1 || typeof input.id!=='string' || !slug.test(input.id) ||
    typeof input.version!=='string' || !verRE.test(input.version) || !Array.isArray(input.assets) || !input.assets.length ||
    input.assets.length > 8) bad('Expected a schema-1 data-only manifest.');
  const approved = permissionSet(input.permissions);
  const assets = input.assets.map((x)=>{
    if (!exactKeys(x,['path','text']) || typeof x.path!=='string' || !allowAssets.test(x.path)) bad('Only flat .md and .txt data assets are accepted.');
    if (!approved.includes(x.path.endsWith('.md') ? 'template:read' : 'notes:read')) bad('An asset uses an undeclared permission.');
    const text = whole(x.text,'asset text',4096);
    // Data is only displayed as text, not interpreted as Markdown or a template language.
    return {path:x.path,text};
  }).sort(byPath);
  if (new Set(assets.map(x=>x.path)).size!==assets.length) bad('Duplicate asset path.');
  const manifest = {schema:1,id:input.id,version:input.version,name:whole(input.name,'pack name',80),
    description:whole(input.description,'description',280),permissions:approved,assets};
  if (/[\r\n]/.test(manifest.name)) bad('Pack name must use one line.');
  if (Buffer.byteLength(JSON.stringify(manifest),'utf8')>32768) bad('Manifest too large.');
  return manifest;
}
const demoName='closing-shift-kit';
const demos = ['1.0.0','1.1.0'].map((version,i) => ({
  schema:1,id:demoName,version,name:'Closing Shift Kit',
  description:i ? 'Two local reference notes for production reviews.' : 'A local reference card for a documentation handoff.',
  permissions:i ? ['notes:read','template:read'] : ['notes:read'],
  assets:[{path:'handoff.txt',text:'Read the source receipt. Verify the proposed change. Preserve the original.'},
    ...(i ? [{path:'checklist.md',text:'# Review\n\n- Inspect the linked receipt.\n- Keep publication manual.'}]:[])]
}));
function getDemo(value) {
  if (typeof value!=='string' || !value.startsWith('sample:')) return value;
  const demo = demos.find(d => 'sample:'+d.version===value);
  return demo || bad('Unknown sample pack.');
}

class Ecosystem {
  constructor(profile,{now=Date.now,receiptFor,projectFor}={}) {
    this.now=now; this.receiptFor=receiptFor; this.projectFor=projectFor;
    fs.mkdirSync(profile,{recursive:true});
    const root = fs.realpathSync(profile), file = path.join(root,'ecosystem.sqlite');
    for(const suffix of ['','-wal','-shm','-journal']) {
      try {
        const info=fs.lstatSync(file+suffix);
        if (!info.isFile() || info.isSymbolicLink() || info.nlink!==1) bad('The ecosystem database file was redirected.');
      } catch(e) { if(e.code!=='ENOENT') throw e; }
    }
    this.db=new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS pack_versions (
        pack TEXT NOT NULL, version TEXT NOT NULL, digest TEXT NOT NULL, manifest TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY(pack,version)
      );
      CREATE TABLE IF NOT EXISTS pack_actions (
        id INTEGER PRIMARY KEY, pack TEXT NOT NULL, version TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('install','rollback')),
        at INTEGER NOT NULL, FOREIGN KEY(pack,version) REFERENCES pack_versions(pack,version)
      );
      CREATE TABLE IF NOT EXISTS studios (
        id TEXT PRIMARY KEY, template TEXT NOT NULL, label TEXT NOT NULL, project TEXT NOT NULL, at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS studio_receipts (
        studio TEXT NOT NULL REFERENCES studios(id), receipt INTEGER NOT NULL, digest TEXT NOT NULL,
        evidence TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(studio,receipt)
      );
      CREATE TABLE IF NOT EXISTS evaluations (
        id INTEGER PRIMARY KEY, studio TEXT NOT NULL, receipt INTEGER NOT NULL, policy TEXT NOT NULL,
        verdict TEXT NOT NULL CHECK(verdict IN ('pass','fail')), details TEXT NOT NULL, at INTEGER NOT NULL,
        FOREIGN KEY(studio,receipt) REFERENCES studio_receipts(studio,receipt), UNIQUE(studio,receipt,policy)
      );
      CREATE TABLE IF NOT EXISTS promotion_actions (
        id INTEGER PRIMARY KEY, studio TEXT NOT NULL REFERENCES studios(id),
        evaluation INTEGER REFERENCES evaluations(id), kind TEXT NOT NULL CHECK(kind IN ('promotion','rollback')),
        previous INTEGER REFERENCES evaluations(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS academy_enrollments (
        studio TEXT PRIMARY KEY REFERENCES studios(id), at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS academy_attempts (
        studio TEXT NOT NULL REFERENCES academy_enrollments(studio),
        evaluation INTEGER NOT NULL REFERENCES evaluations(id), policy TEXT NOT NULL,
        payload TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY(studio,evaluation,policy)
      );
    `);
    for(const table of ['pack_versions','pack_actions','studios','studio_receipts','evaluations','promotion_actions','academy_enrollments','academy_attempts'])
      for(const verb of ['UPDATE','DELETE'])
        this.db.exec(`CREATE TRIGGER IF NOT EXISTS prevent_${verb}_${table} BEFORE ${verb} ON ${table}
          BEGIN SELECT RAISE(ABORT,'Append-only ecosystem record.'); END;`);
  }
  close() { this.db.close(); }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value=fn(); this.db.exec('COMMIT'); return value; }
    catch(e) { this.db.exec('ROLLBACK'); throw e; }
  }
  preview(input,expected=null) {
    const manifest=manifestOf(getDemo(input)), fingerprint=digest(manifest);
    if (expected!==null && (typeof expected!=='string' || !digestRE.test(expected) || expected!==fingerprint)) bad('Manifest SHA-256 did not match.');
    return {manifest,digest:fingerprint,matched:expected!==null};
  }
  install(input,expected,approvedPermissions) {
    if (typeof expected!=='string' || !digestRE.test(expected)) bad('Review the manifest SHA-256 before installing.');
    const {manifest:m,digest:d}=this.preview(input,expected);
    if (JSON.stringify(permissionSet(approvedPermissions))!==JSON.stringify(m.permissions)) bad('Approve each exact permission first.');
    return this.tx(()=>{
      const current=this.db.prepare('SELECT version FROM pack_actions WHERE pack=? ORDER BY id DESC LIMIT 1').get(m.id);
      const old=this.db.prepare('SELECT digest FROM pack_versions WHERE pack=? AND version=?').get(m.id,m.version);
      if(old && old.digest!==d) bad('That version already has different recorded content.');
      if(current?.version===m.version) return {id:m.id,version:m.version,digest:d,changed:false};
      if (!old) {
        if(this.db.prepare('SELECT count(*) c FROM pack_versions').get().c>=128) bad('Local pack history is full.');
        this.db.prepare('INSERT INTO pack_versions VALUES(?,?,?,?,?)').run(m.id,m.version,d,JSON.stringify(m),this.now());
      }
      this.db.prepare('INSERT INTO pack_actions(pack,version,kind,at) VALUES(?,?,?,?)').run(m.id,m.version,'install',this.now());
      return {id:m.id,version:m.version,digest:d,changed:true};
    });
  }
  rollback(id,version,approvedPermissions) {
    if(typeof id!=='string' || !slug.test(id) || typeof version!=='string' || !verRE.test(version)) bad('Invalid pack version.');
    return this.tx(()=>{
      const target=this.db.prepare('SELECT * FROM pack_versions WHERE pack=? AND version=?').get(id,version);
      if(!target) bad('Only an installed historical version can be restored.');
      const {manifest:m,digest:d}=this.preview(target.manifest,target.digest);
      if (JSON.stringify(permissionSet(approvedPermissions))!==JSON.stringify(m.permissions)) bad('Approve the restored version’s exact permissions.');
      const current=this.db.prepare('SELECT version FROM pack_actions WHERE pack=? ORDER BY id DESC LIMIT 1').get(id);
      if(current?.version===version) return {id,version,digest:d,changed:false};
      this.db.prepare('INSERT INTO pack_actions(pack,version,kind,at) VALUES(?,?,?,?)').run(id,version,'rollback',this.now());
      return {id,version,digest:d,changed:true};
    });
  }
  studio(id) {
    const entry=this.db.prepare('SELECT * FROM studios WHERE id=?').get(checkId(id,'studio'));
    return entry || bad('Unknown studio.');
  }
  createStudio(template,label,project) {
    if(!templates.some(t=>t.id===template)) bad('Unknown studio template.');
    const checked=checkId(project,'project');
    if (typeof this.projectFor === 'function' && this.projectFor(checked)?.id!==checked) bad('Unknown studio project.');
    const name=whole(label,'studio name',64);
    if(/[\r\n]/.test(name)) bad('Studio name must use one line.');
    return this.tx(()=>{
      const current=this.db.prepare('SELECT * FROM studios WHERE template=? AND label=? AND project=?').get(template,name,checked);
      if(current) return current;
      if(this.db.prepare('SELECT count(*) c FROM studios').get().c>=40) bad('Local studio limit reached.');
      const id=randomUUID(); this.db.prepare('INSERT INTO studios VALUES(?,?,?,?,?)').run(id,template,name,checked,this.now());
      return this.studio(id);
    });
  }
  evidence(studio,receiptId) {
    if(typeof this.receiptFor!=='function') bad('No Closing Shift receipt source is connected.');
    const r=this.receiptFor(checkNumber(receiptId));
    if(!r || r.id!==receiptId || r.project!==studio.project || !digestRE.test(r.digest || '')) bad('Receipt does not belong to this project or is invalid.');
    const sanitizeLinks=value=>{
      if(value===null) return null;
      if(!Array.isArray(value) || value.length>250) bad('Unexpected receipt link evidence.');
      return value.map(x=>{
        if(!x || !Number.isSafeInteger(x.line) || x.line<1 || typeof x.target!=='string' || !/^docs\/[a-z][a-z0-9-]{0,60}\.md$/.test(x.target) ||
          typeof x.exists!=='boolean') bad('Unexpected receipt link evidence.');
        return {line:x.line,target:x.target,exists:x.exists};
      });
    };
    return {id:r.id,project:r.project,sourceDigest:r.digest,status:whole(r.status,'receipt status',32),
      mode:whole(r.mode,'receipt mode',32),before:sanitizeLinks(r.before),after:sanitizeLinks(r.after),
      patchDigest:typeof r.patch==='string' && r.patch.length ? digest(r.patch) : null};
  }
  linkReceipt(studioId,receiptId) {
    const entry=this.studio(studioId), evidence=this.evidence(entry,receiptId), fingerprint=digest(evidence);
    return this.tx(()=>{
      const prior=this.db.prepare('SELECT digest FROM studio_receipts WHERE studio=? AND receipt=?').get(entry.id,evidence.id);
      if (prior && prior.digest!==fingerprint) bad('The source receipt changed.');
      if (!prior) {
        if(this.db.prepare('SELECT count(*) c FROM studio_receipts WHERE studio=?').get(entry.id).c>=40) bad('Local studio receipt limit reached.');
        this.db.prepare('INSERT INTO studio_receipts VALUES(?,?,?,?,?)').run(entry.id,evidence.id,fingerprint,JSON.stringify(evidence),this.now());
      }
      return {studio:entry.id,receipt:evidence.id,digest:fingerprint,status:evidence.status,mode:evidence.mode};
    });
  }
  evaluate(studioId,receiptId) {
    const entry=this.studio(studioId), fresh=this.evidence(entry,receiptId);
    return this.tx(()=>{
      const linked=this.db.prepare('SELECT digest,evidence FROM studio_receipts WHERE studio=? AND receipt=?').get(entry.id,receiptId);
      if(!linked || linked.digest!==digest(fresh)) bad('Link a current, real Closing Shift receipt first.');
      const e=JSON.parse(linked.evidence);
      const policy='documentation-handoff-v1';
      const previous=this.db.prepare('SELECT * FROM evaluations WHERE studio=? AND receipt=? AND policy=?').get(entry.id,receiptId,policy);
      if(previous) return {...previous,details:JSON.parse(previous.details)};
      const before=e.before || [], after=e.after || [];
      const checks={
        patchReview:e.status==='review',
        validPatchFingerprint:!!e.patchDigest,
        exactlyOneMissingBefore:before.filter(x=>!x.exists).length===1,
        allLinksFoundAfter:after.length>0 && after.length===before.length && after.every(x=>x.exists),
        unchangedKnownLinks:before.length===after.length && before.every((x,i)=>x.line===after[i].line && (!x.exists || x.target===after[i].target))
      };
      const details={scope:'Documentation evidence only',checks,sourceMode:e.mode,linkedDigest:linked.digest};
      const verdict=Object.values(checks).every(Boolean)?'pass':'fail';
      const at=this.now();
      const result=this.db.prepare('INSERT INTO evaluations(studio,receipt,policy,verdict,details,at) VALUES(?,?,?,?,?,?)').run(entry.id,receiptId,policy,verdict,JSON.stringify(details),at);
      return {id:Number(result.lastInsertRowid),studio:entry.id,receipt:receiptId,policy,verdict,details,at};
    });
  }
  enroll(studioId,approved) {
    if(approved!==true) bad('Confirm this studio’s holdout requirement first.');
    this.studio(studioId);
    return this.tx(()=>{
      this.db.prepare('INSERT OR IGNORE INTO academy_enrollments(studio,at) VALUES(?,?)').run(studioId,this.now());
      return this.db.prepare('SELECT * FROM academy_enrollments WHERE studio=?').get(studioId);
    });
  }
  academyAttempt(studioId,evaluationId) {
    const row=this.db.prepare('SELECT payload,at FROM academy_attempts WHERE studio=? AND evaluation=? AND policy=?')
      .get(studioId,evaluationId,academyPolicy);
    return row?{...JSON.parse(row.payload),at:row.at}:null;
  }
  passingEvaluation(studio,evaluationId) {
    const e=this.db.prepare('SELECT * FROM evaluations WHERE studio=? AND id=?').get(studio.id,checkNumber(evaluationId));
    if(!e||e.verdict!=='pass') bad('Only a passing evaluation from this studio is eligible.');
    const linkedDigest=JSON.parse(e.details).linkedDigest;
    if(digest(this.evidence(studio,e.receipt))!==linkedDigest) bad('The underlying receipt changed; use new evidence.');
    return {e,linkedDigest};
  }
  assess(studioId,evaluationId,approved) {
    if(approved!==true) bad('Approve the local Academy check first.');
    const studio=this.studio(studioId);
    return this.tx(()=>{
      if(!this.db.prepare('SELECT 1 FROM academy_enrollments WHERE studio=?').get(studio.id)) bad('Enroll this studio first.');
      const {e,linkedDigest}=this.passingEvaluation(studio,evaluationId);
      const prior=this.academyAttempt(studio.id,e.id);
      if(prior)return {...prior,changed:false};
      const result={...runHoldouts(),evaluation:e.id,linkedDigest};
      const at=this.now();
      this.db.prepare('INSERT INTO academy_attempts(studio,evaluation,policy,payload,at) VALUES(?,?,?,?,?)')
        .run(studio.id,e.id,academyPolicy,JSON.stringify(result),at);
      return {...result,at,changed:true};
    });
  }
  promote(studioId,evaluationId,approved) {
    if(approved!==true) bad('Explicit approval is required to promote.');
    const studio=this.studio(studioId); checkNumber(evaluationId);
    return this.tx(()=>{
      const e=this.db.prepare('SELECT * FROM evaluations WHERE studio=? AND id=?').get(studioId,evaluationId);
      if(!e||e.verdict!=='pass') bad('Only a passing evaluation from this studio can be promoted.');
      const current=this.db.prepare('SELECT evaluation FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 1').get(studioId)?.evaluation ?? null;
      if(current===evaluationId) return {studio:studioId,evaluation:evaluationId,changed:false};
      if(this.db.prepare('SELECT 1 FROM academy_enrollments WHERE studio=?').get(studioId)){
        const {linkedDigest}=this.passingEvaluation(studio,evaluationId);
        const attempt=this.academyAttempt(studioId,evaluationId);
        if(!attempt || attempt.verdict!=='pass' || attempt.fixtureDigest!==fixtureDigest || attempt.linkedDigest!==linkedDigest)
          bad('An enrolled studio requires passing holdouts for this evaluation.');
      }
      this.db.prepare('INSERT INTO promotion_actions(studio,evaluation,kind,previous,at) VALUES(?,?,?,?,?)')
        .run(studioId,evaluationId,'promotion',current,this.now());
      return {studio:studioId,evaluation:evaluationId,changed:true};
    });
  }
  revert(studioId,evaluationId,approved) {
    if(approved!==true) bad('Explicit approval is required to roll back.');
    this.studio(studioId); checkNumber(evaluationId);
    return this.tx(()=>{
      const action=this.db.prepare('SELECT evaluation,previous FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 1').get(studioId);
      if(!action || action.evaluation===null || action.evaluation!==evaluationId) bad('Roll back the studio’s current promotion.');
      this.db.prepare('INSERT INTO promotion_actions(studio,evaluation,kind,previous,at) VALUES(?,?,?,?,?)')
        .run(studioId,action.previous,'rollback',action.evaluation,this.now());
      return {studio:studioId,evaluation:action.previous,changed:true};
    });
  }
  summary() {
    const packs=this.db.prepare(`SELECT v.pack id,v.version,v.digest,v.manifest,a.kind action,a.at
      FROM pack_versions v LEFT JOIN pack_actions a ON a.id=(SELECT max(id) FROM pack_actions WHERE pack=v.pack)
      ORDER BY v.pack,v.at DESC,v.rowid DESC`).all().map(({manifest,...v})=>{
      const m=manifestOf(manifest);
      const active=this.db.prepare('SELECT version FROM pack_actions WHERE pack=? ORDER BY id DESC LIMIT 1').get(v.id);
      return {...v,name:m.name,description:m.description,permissions:m.permissions,active:active?.version===v.version};
    });
    const studios=this.db.prepare('SELECT * FROM studios ORDER BY at DESC,rowid DESC').all().map(s=>({
      ...s,
      enrollment:this.db.prepare('SELECT at FROM academy_enrollments WHERE studio=?').get(s.id)??null,
      links:this.db.prepare('SELECT receipt,digest,evidence,at FROM studio_receipts WHERE studio=? ORDER BY at DESC,receipt DESC').all(s.id)
        .map(({evidence,...link})=>{const e=JSON.parse(evidence);return {...link,status:e.status,mode:e.mode};}),
      evaluations:this.db.prepare('SELECT * FROM evaluations WHERE studio=? ORDER BY id DESC').all(s.id)
        .map(({details,...e})=>({...e,details:JSON.parse(details),academy:this.academyAttempt(s.id,e.id)})),
      activeEvaluation:this.db.prepare('SELECT evaluation FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 1').get(s.id)?.evaluation ?? null,
      decisions:this.db.prepare('SELECT id,evaluation,kind,previous,at FROM promotion_actions WHERE studio=? ORDER BY id DESC LIMIT 20').all(s.id)
    }));
    return {mode:'local-data-only',templates,samples:demos.map(m=>({id:'sample:'+m.version,name:m.name,version:m.version})),
      packs,studios,exchangeHistory:this.db.prepare('SELECT id,pack,version,kind,at FROM pack_actions ORDER BY id DESC LIMIT 20').all()};
  }
}
module.exports={Ecosystem};
