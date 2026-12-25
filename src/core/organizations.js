'use strict';

// Metadata only: operational data remains in the existing profile's Multiverse
// and Harness stores. The selected profile is consumed on the next app start.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {redact} = require('../harness/tools');
const LEGACY = 'legacy', CAP = 12, LIMIT = 256 * 1024;
const WORLD_CAP = 12, WORLD_SCAN_CAP = 32;
const WORLD_STORES = ['mall.db','staff.db','housing.db','colony.db','ecosystem.sqlite','world-shares.db'];
const SQLITE_SUFFIXES = ['', '-wal', '-shm', '-journal'];
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const FIELDS = Object.freeze({name: 80, mission: 1000, objectives: 1000, brandGuidelines: 1000,
  operatingProcedures: 1000, targetCustomers: 1000, productsServices: 1000});
const keys = Object.keys(FIELDS);
const isObject = x => x !== null && typeof x === 'object' &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const exact = (x, allowed) => isObject(x) && Reflect.ownKeys(x).length === allowed.length &&
  allowed.every(key => Object.hasOwn(x,key));
const validId = id => typeof id === 'string' && (id === LEGACY || ID.test(id));
const missing = err => err.code === 'ENOENT';

function fields(input, previous = null) {
  if (!isObject(input) || Reflect.ownKeys(input).some(key => !keys.includes(key)))
    throw Error('Unknown organization field.');
  const result = {};
  for (const key of keys) {
    const value = Object.hasOwn(input,key) ? input[key] : previous?.[key] ?? '';
    if (typeof value !== 'string' || value.length > FIELDS[key] * 2) throw Error('Invalid organization text.');
    // Permit line breaks in business notes, but refuse invisible controls.
    const clean = value.replace(/\r\n/g,'\n').trim();
    if ([...clean].length > FIELDS[key] || /[\p{Cc}\p{Cf}]/u.test(clean.replace(key === 'name' ? /$^/g : /\n/g,'')) ||
        (key === 'name' && !clean)) throw Error('Invalid organization text.');
    if (redact(clean)!==clean) throw Error('Remove credential-like text from the business profile.');
    result[key] = clean;
  }
  return result;
}
const initial = () => ({version:1, selectedId:LEGACY, organizations:[
  {id:LEGACY, ...fields({name:'Original workspace'}), legacy:true}
]});
const copy = value => JSON.parse(JSON.stringify(value));
function statOrMissing(filename) {
  try { return fs.lstatSync(filename); } catch (err) { if (missing(err)) return null; throw err; }
}
function directory(filename, optional=false) {
  const st=statOrMissing(filename);
  if (!st && optional) return false;
  if (!st || !st.isDirectory() || st.isSymbolicLink()) throw Error('Organization storage is redirected or missing.');
  // The parent may have a platform alias (e.g. /var on macOS), but neither
  // this directory nor any of the registry-owned path components may redirect.
  const canonical = path.join(fs.realpathSync(path.dirname(filename)), path.basename(filename));
  if (fs.realpathSync(filename) !== canonical) throw Error('Organization storage is redirected.');
  return true;
}
// Preflight only fixed storage roots. No traversal of arbitrary project files,
// no reads of database contents or credentials. This is not an OS sandbox
// and does not prevent a same-user process from swapping files after checks.
function knownFile(filename,maxSize=Infinity) {
  const st=statOrMissing(filename);
  if(!st)return;
  if(!st.isFile() || st.isSymbolicLink() || st.nlink!==1 || st.size>maxSize ||
      fs.realpathSync(filename)!==path.join(fs.realpathSync(path.dirname(filename)),path.basename(filename)))
    throw Error('Organization operational storage is not a private regular file.');
}
function checkDatabases(folder,names) {
  for(const name of names)for(const suffix of SQLITE_SUFFIXES) knownFile(path.join(folder,name+suffix));
}
function checkWorldStores(world) {
  checkDatabases(world,WORLD_STORES);
  const harness=path.join(world,'harness');
  if(directory(harness,true)) {
    checkDatabases(harness,['harness.db','harness.mutex']);
    for(const name of ['harness.lock','harness-token','observer-token','worker-secret']) knownFile(path.join(harness,name));
    for(const name of ['workspaces','plugins','no-hooks']) directory(path.join(harness,name),true);
  }
}
function checkOperational(profile) {
  if(!directory(profile,true))return; // First legacy launch may not have data yet.
  checkWorldStores(profile);
  for(const name of ['display.json','presence.json'])knownFile(path.join(profile,name));
  const catalogueDir=path.join(profile,'.multiverse');
  if(!directory(catalogueDir,true))return;
  knownFile(path.join(catalogueDir,'catalogue.json'),16*1024);
  // The Multiverse owns at most eleven UUID child worlds and some temporary
  // catalogue files. Cap directory enumeration too rather than traversing
  // arbitrary/unbounded user-created entries.
  let seen=0, worlds=0;
  const scan=fs.opendirSync(catalogueDir);
  try {
    for(let entry; (entry=scan.readSync())!==null;) {
      if(++seen>WORLD_SCAN_CAP)throw Error('Organization world storage exceeds the bounded scan.');
      if(!ID.test(entry.name))continue;
      if(++worlds>=WORLD_CAP)throw Error('Organization world storage exceeds the world cap.');
      const world=path.join(catalogueDir,entry.name);
      directory(world);
      checkWorldStores(world);
    }
  } finally {scan.closeSync();}
}
function regular(filename) {
  const st=statOrMissing(filename);
  if (!st) return null;
  if (!st.isFile() || st.isSymbolicLink() || st.nlink!==1 || st.size>LIMIT)
    throw Error('Organization catalogue is not a private bounded regular file.');
  return st;
}
function rawFile(filename) {
  const before=regular(filename);
  if (!before) return null;
  const fd=fs.openSync(filename,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st=fs.fstatSync(fd);
    if (!st.isFile() || st.nlink!==1 || st.dev!==before.dev || st.ino!==before.ino || st.size>LIMIT)
      throw Error('Organization catalogue changed.');
    const buf=Buffer.alloc(LIMIT+1);
    let total=0, count;
    while (total < buf.length && (count=fs.readSync(fd,buf,total,buf.length-total,null))>0) total+=count;
    if (total>LIMIT) throw Error('Organization catalogue exceeds size limit.');
    return buf.subarray(0,total);
  } finally {fs.closeSync(fd);}
}

class OrganizationRegistry {
  #state; #raw;
  constructor(baseProfile) {
    if (typeof baseProfile !== 'string' || !baseProfile.trim() || baseProfile.includes('\0'))
      throw Error('Invalid base profile.');
    this.base=path.resolve(baseProfile);
    if (this.base===path.parse(this.base).root) throw Error('A profile cannot be the filesystem root.');
    this.root=path.join(this.base,'.enterprise');
    this.organizations=path.join(this.root,'organizations');
    this.catalogue=path.join(this.root,'catalogue.json');
    this.#raw=this.#readRaw();
    this.#state=this.#raw===null ? initial() : this.#parse(this.#raw);
    // Selected profile is checked before any operational runtime can open.
    this.profileFor(this.selectedId);
    Object.freeze(this); // Paths are fixed for this registry instance.
  }
  #readRaw() {
    if (!directory(this.base,true) || !directory(this.root,true)) return null;
    const hasOrganizations=directory(this.organizations,true);
    const raw=rawFile(this.catalogue);
    if (raw!==null && !hasOrganizations) throw Error('Organization storage is missing.');
    // Only an empty, never initialized folder can be treated as a legacy install.
    if (raw===null && hasOrganizations && fs.readdirSync(this.organizations).length)
      throw Error('Organization catalogue is missing; restore a verified backup.');
    return raw;
  }
  #parse(raw) {
    let state;
    try {state=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));} catch {throw Error('Organization catalogue is unreadable.');}
    if (!exact(state,['version','selectedId','organizations']) || state.version!==1 ||
        !validId(state.selectedId) || !Array.isArray(state.organizations) ||
        state.organizations.length<1 || state.organizations.length>CAP)
      throw Error('Unrecognized organization catalogue.');
    const ids=new Set(), names=new Set();
    for (const record of state.organizations) {
      if (!exact(record,['id',...keys,'legacy']) || !validId(record.id) ||
          record.legacy!==(record.id===LEGACY) || ids.has(record.id)) throw Error('Invalid organization entry.');
      const clean=fields(Object.fromEntries(keys.map(key=>[key,record[key]])));
      if(keys.some(key=>clean[key]!==record[key])) throw Error('Noncanonical organization text.');
      const name=record.name.toLowerCase();
      if(names.has(name)) throw Error('Duplicate organization name.');
      ids.add(record.id);names.add(name);
      if (!record.legacy) this.#checkProfile(record.id);
    }
    if(!ids.has(LEGACY)||!ids.has(state.selectedId)) throw Error('Organization selection is missing.');
    return state;
  }
  #checkProfile(id) {
    directory(this.base);directory(this.root);directory(this.organizations);
    const folder=path.join(this.organizations,id);
    directory(folder);
    const profile=path.join(folder,'profile');
    directory(profile);
    return profile;
  }
  #checkCurrent() {
    const current=this.#readRaw();
    if ((current===null)!==(this.#raw===null) || (current!==null&&!current.equals(this.#raw)))
      throw Error('Organization catalogue changed; reopen it.');
    if (current!==null) this.#parse(current);
  }
  #makeDirectory(filename, recursive=false) {
    try {fs.mkdirSync(filename,{mode:0o700,recursive});} catch (err) {if(err.code!=='EEXIST') throw err;}
    directory(filename);
  }
  #persist(state) {
    this.#checkCurrent();
    this.#makeDirectory(this.base,true);
    this.#makeDirectory(this.root);
    this.#makeDirectory(this.organizations);
    const raw=Buffer.from(JSON.stringify(state)+'\n','utf8');
    if (raw.length>LIMIT) throw Error('Organization catalogue exceeds size limit.');
    // Validate all referenced profile roots before publishing new metadata.
    this.#parse(raw);
    const temp=path.join(this.root,'.write-'+randomUUID());
    try {
      const fd=fs.openSync(temp,'wx',0o600);
      try {fs.writeFileSync(fd,raw);fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
      this.#checkCurrent();
      fs.renameSync(temp,this.catalogue);
      this.#raw=raw;
      this.#state=state;
    } finally {try{fs.unlinkSync(temp);}catch(err){if(!missing(err))throw err;}}
  }
  #record(id) {
    if (!validId(id)) throw Error('Unknown organization.');
    const record=this.#state.organizations.find(record=>record.id===id);
    if (!record) throw Error('Unknown organization.');
    return record;
  }
  #unique(name,id=null) {
    if(this.#state.organizations.some(record=>record.id!==id && record.name.toLowerCase()===name.toLowerCase()))
      throw Error('An organization already has that name.');
  }
  get selectedId() {return this.#state.selectedId;}
  list() {
    this.#checkCurrent();
    return copy({selectedId:this.selectedId,organizations:this.#state.organizations});
  }
  profileFor(id) {
    this.#checkCurrent();
    const record=this.#record(id);
    const profile=record.legacy?this.base:this.#checkProfile(id);
    checkOperational(profile);
    return profile;
  }
  #createProfile(input,populate) {
    this.#checkCurrent();
    if(this.#state.organizations.length>=CAP) throw Error('This installation already has 12 organizations.');
    const content=fields(input);
    this.#unique(content.name);
    // Publish the legacy-only catalogue first. A failed later create may
    // leave an unreferenced UUID folder, but it can never be selected/reused.
    if(this.#raw===null)this.#persist(copy(this.#state));
    this.#checkCurrent();
    const id=randomUUID();
    const folder=path.join(this.organizations,id);
    directory(this.organizations);
    fs.mkdirSync(folder,{mode:0o700});
    directory(folder);
    const profile=path.join(fs.realpathSync(folder),'profile');
    // Restore prepares an entirely new profile before publishing its identity.
    // A failed operation never selects or replaces an existing profile.
    populate(profile);
    checkOperational(profile);
    const record={id,...content,legacy:false};
    this.#persist({...this.#state,organizations:[...this.#state.organizations,record]});
    return copy(record);
  }
  create(input) {return this.#createProfile(input,profile=>fs.mkdirSync(profile,{mode:0o700}));}
  restore(input,backupFolder,manifestSha256) {
    if(typeof manifestSha256!=='string'||!/^[a-f0-9]{64}$/.test(manifestSha256))throw Error('Missing reviewed backup digest.');
    return this.#createProfile(input,profile=>require('./backup').restoreBackup(backupFolder,profile,{expectedManifest:manifestSha256,strict:true}));
  }
  update(id,input) {
    this.#checkCurrent();
    const previous=this.#record(id), content=fields(input,previous);
    this.#unique(content.name,id);
    const record={id,...content,legacy:previous.legacy};
    this.#persist({...this.#state,organizations:this.#state.organizations.map(old=>old.id===id?record:old)});
    return copy(record);
  }
  select(id) {
    this.#checkCurrent();
    this.profileFor(id);
    if(this.selectedId!==id)this.#persist({...this.#state,selectedId:id});
    return this.list();
  }
}
module.exports={OrganizationRegistry,businessFields:fields};
