'use strict';
// Comfort and display choices for this computer: motion, effects, light, size, sound and the
// graphics card. They belong to the app, not to a world, so they live beside the worlds in the
// profile folder. Every field is checked; anything unknown falls back to its default.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID}=require('node:crypto');

const FILE = 'display.json';
const CHOICES = Object.freeze({
  motion: ['system', 'reduce', 'full'],
  effects: ['full', 'balanced', 'low'],
  lighting: ['local', 'night', 'dusk', 'day'],
  scale: [100, 125, 150],
  idleMinutes: [0, 1, 3, 5, 10, 15, 30],
  gpu: ['on', 'off'],
  finderShortcut: ['standard', 'shifted', 'disabled'],
  aesthetic: ['classic', 'rain-archive', 'midnight-ballroom', 'bossa-nova-lounge', 'frutiger-aero', 'corporate-dystopia', 'minimalist-productivity'],
});
// Fixed built-in directory keys only; never paths or user-created world IDs.
const AESTHETIC_DISTRICTS = Object.freeze(['nexus','mall','engineering','archive','observatory','industrial',
  'residential','botanical','midnight','dreamscape','backrooms','hypernet']);
const districtMap=value=>Object.fromEntries(AESTHETIC_DISTRICTS.filter(id=>
  value&&Object.hasOwn(value,id)&&CHOICES.aesthetic.includes(value[id])).map(id=>[id,value[id]]));
const APPEARANCE_LIMIT=4096;
const POWER_PROFILE_FORMAT='liminal-low-power-presentation/1';
const POWER_FIELDS=Object.freeze(['motion','effects','idleMinutes']);
const LOW_POWER=Object.freeze({motion:'reduce',effects:'low',idleMinutes:0});
const ownData=(value,keys)=>value!==null&&typeof value==='object'&&!require('node:util').types.isProxy(value)&&!Array.isArray(value)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(value))&&Reflect.ownKeys(value).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(value,k);return d?.enumerable===true&&Object.hasOwn(d,'value');});
const powerTuple=value=>{
  if(!ownData(value,POWER_FIELDS)||!POWER_FIELDS.every(k=>CHOICES[k].includes(value[k])))return null;
  return Object.fromEntries(POWER_FIELDS.map(k=>[k,value[k]]));
};
function normalizePowerProfile(value){
  if(value===null||value===undefined)return null;
  if(!ownData(value,['version','previous'])||value.version!==1)return 'unavailable';
  const previous=powerTuple(value.previous);return previous?{version:1,previous}:'unavailable';
}
function powerProfilePlan(prefs,op){
  const current=powerTuple(Object.fromEntries(POWER_FIELDS.map(k=>[k,prefs?.[k]]))),snapshot=normalizePowerProfile(prefs?.powerProfile);
  if(!current||snapshot==='unavailable'||!['apply','restore','keep'].includes(op)||op==='apply'&&snapshot!==null||op!=='apply'&&snapshot===null)
    throw Error('Low-power presentation snapshot unavailable or already active. Review the current saved display choices.');
  return {format:POWER_PROFILE_FORMAT,op,current,previous:op==='apply'?current:snapshot.previous,
    target:op==='apply'?{...LOW_POWER}:op==='restore'?snapshot.previous:current};
}
function changePowerProfile(prefs,op){
  const p=powerProfilePlan(prefs,op);
  return normalize({...prefs,...p.target,powerProfile:op==='apply'?{version:1,previous:p.previous}:null},prefs);
}

const exactObject=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
  (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
function appearanceText(prefs){
  return JSON.stringify({schema:1,aesthetic:prefs.aesthetic,districtAesthetics:districtMap(prefs.districtAesthetics)},null,2);
}
function parseAppearance(text){
  if(typeof text!=='string'||text.length>APPEARANCE_LIMIT||Buffer.byteLength(text,'utf8')>APPEARANCE_LIMIT)
    throw Error('Appearance profile must be JSON text of at most 4096 bytes.');
  let value;
  try{value=JSON.parse(text);}catch{throw Error('Appearance profile is not valid JSON.');}
  const rules=value?.districtAesthetics;
  if(!exactObject(value,['schema','aesthetic','districtAesthetics'])||value.schema!==1||
    !CHOICES.aesthetic.includes(value.aesthetic)||!exactObject(rules,Object.keys(rules??{}))||
    Object.keys(rules).length>AESTHETIC_DISTRICTS.length||Object.entries(rules).some(([id,preset])=>
      !AESTHETIC_DISTRICTS.includes(id)||!CHOICES.aesthetic.includes(preset)))
    throw Error('Appearance profile may contain only schema 1, a fixed global preset and known district presets.');
  const canonical=appearanceText(value);
  if(text.replace(/\r\n/g,'\n').trim()!==canonical)
    throw Error('Paste the exact exported appearance JSON (original key order and formatting; duplicates are not allowed).');
  return {profile:JSON.parse(canonical),canonical};
}
const APPEARANCE_LIBRARY_LIMIT=32;
const validAppearanceLabel=label=>typeof label==='string'&&label.length<=48&&
  label===label.trim()&&/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(label);
function appearanceLibrary(value){
  if(!Array.isArray(value)||value.length>APPEARANCE_LIBRARY_LIMIT)return [];
  const labels=new Set(), records=[];
  for(const row of value){
    if(!exactObject(row,['label','text'])||!validAppearanceLabel(row.label)||labels.has(row.label.toLowerCase()))return [];
    try{
      const {canonical}=parseAppearance(row.text);
      if(row.text!==canonical)return [];
      labels.add(row.label.toLowerCase()); records.push({label:row.label,text:canonical});
    }catch{return [];}
  }
  return records;
}
function changeAppearanceLibrary(current,request){
  const op=request?.op;
  const keys=op==='save'?['op','label','expectedText','approved']:
    op==='rename'?['op','label','newLabel','expectedText','approved']:
    ['remove','apply'].includes(op)?['op','label','expectedText','approved']:null;
  if(!keys||!exactObject(request,keys)||request.approved!==true||!validAppearanceLabel(request.label))
    throw Error('Confirm exactly one named appearance action using a valid label.');
  const source=appearanceLibrary(current.appearanceLibrary);
  const matching=source.findIndex(row=>row.label.toLowerCase()===request.label.toLowerCase());
  const exact=source[matching]?.label===request.label;
  const {canonical}=parseAppearance(request.expectedText);
  if(canonical!==request.expectedText)throw Error('Review the exact saved appearance text.');
  if(op==='save'){
    if(matching>=0)throw Error('That appearance label already exists.');
    if(source.length>=APPEARANCE_LIBRARY_LIMIT)throw Error('The named appearance library holds at most 32 entries.');
    if(appearanceText(current)!==canonical)throw Error('The current appearance changed; refresh before saving.');
    source.push({label:request.label,text:canonical});
  }else{
    if(!exact||source[matching].text!==canonical)throw Error('The named appearance changed; select and review it again.');
    if(op==='apply'){
      const {profile}=parseAppearance(canonical);
      return normalize({...current,aesthetic:profile.aesthetic,districtAesthetics:profile.districtAesthetics},current);
    }
    if(op==='remove')source.splice(matching,1);
    else{
      if(!validAppearanceLabel(request.newLabel)||source.some((row,i)=>i!==matching&&row.label.toLowerCase()===request.newLabel.toLowerCase()))
        throw Error('Choose a unique appearance label of 1–48 letters, numbers, spaces, dots, dashes or underscores.');
      source[matching]={label:request.newLabel,text:canonical};
    }
  }
  return normalize({...current,appearanceLibrary:source},current);
}
const CUES = Object.freeze(['approval', 'done', 'failed']);
// A pin is just a name of one existing operator panel. Never a command, URL,
// project ID or script. An older client's display file still loads with no pins.
// The renderer's catalog is checked against this list by the launcher tests.
const DESKTOP_APP_IDS = Object.freeze([
  'workdayReview', 'taskTriage', 'approvalAttention', 'command', 'office', 'automation', 'calendar', 'workflows', 'graphs', 'lab',
  'memory', 'notes', 'research', 'hr', 'staff', 'crew', 'calculator', 'spreadsheet', 'timeTracker',
  'auditCheckpoint', 'workerCapacity', 'server', 'localai', 'market', 'relay', 'settings', 'maintenance', 'updates',
  'worlds', 'layout', 'ecosystem', 'colony', 'case',
]);
const validPins = value => Array.isArray(value) && value.length <= DESKTOP_APP_IDS.length
  && Array.from(value).every(id => DESKTOP_APP_IDS.includes(id)) && new Set(value).size === value.length;
const DEFAULTS = Object.freeze({
  motion: 'system', effects: 'full', lighting: 'local', scale: 100, gpu: 'on', idleMinutes: 5, aesthetic: 'classic',
  finderShortcut: 'standard',
  powerProfile: null,
  districtAesthetics: Object.freeze({}),
  appearanceLibrary: Object.freeze([]),
  desktopPins: Object.freeze([]),
  sound: Object.freeze({ on: false, volume: 50, approval: true, done: true, failed: true }),
});

const ok = (value, field) => CHOICES[field].includes(value);
// A bad value keeps what was there before (base), and the default only if that is bad too.
const pick = (value, field, base) => (ok(value, field) ? value : ok(base[field], field) ? base[field] : DEFAULTS[field]);
const okVolume = (v) => Number.isInteger(v) && v >= 0 && v <= 100;

// A whole, valid set of choices from anything (a saved file, a renderer request, nothing).
function normalize(input = {}, base = DEFAULTS) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const field of Object.keys(CHOICES)) out[field] = pick(field in src ? src[field] : base[field], field, base);
  out.districtAesthetics=districtMap(Object.hasOwn(src,'districtAesthetics')?src.districtAesthetics:base.districtAesthetics);
  out.appearanceLibrary=appearanceLibrary(Object.hasOwn(src,'appearanceLibrary')?src.appearanceLibrary:base.appearanceLibrary);
  const powerField=Object.getOwnPropertyDescriptor(src,'powerProfile');
  out.powerProfile=normalizePowerProfile(powerField?Object.hasOwn(powerField,'value')?powerField.value:'unavailable':base.powerProfile);
  const s = src.sound && typeof src.sound === 'object' ? src.sound : {};
  const was = base.sound || DEFAULTS.sound;
  const volume = 'volume' in s ? Number(s.volume) : was.volume;
  out.sound = {
    on: typeof s.on === 'boolean' ? s.on : !!was.on,
    volume: okVolume(volume) ? volume : okVolume(was.volume) ? was.volume : DEFAULTS.sound.volume,
  };
  for (const cue of CUES) out.sound[cue] = typeof s[cue] === 'boolean' ? s[cue] : was[cue] !== false;
  // Invalid updates retain the last valid list, malformed saved lists fall back
  // to no pins. Copy the list rather than keeping a renderer-owned reference.
  const pins = Object.hasOwn(src, 'desktopPins') ? src.desktopPins : base.desktopPins;
  out.desktopPins = [...(validPins(pins) ? pins : validPins(base.desktopPins) ? base.desktopPins : DEFAULTS.desktopPins)];
  return out;
}

// A launch override, never a new saved preference. Keep the operator's choices
// for normal launches even if a client sends the entire effective view back.
const PI_LOW_POWER = Object.freeze({ motion: 'reduce', effects: 'low', lighting: 'night' });
function forSession(saved, lowPower) {
  return lowPower ? { ...saved, ...PI_LOW_POWER, lowPower: true } : saved;
}

function merge(current, change, lowPower = false) {
  const c = change && typeof change === 'object' ? change : {};
  if(Object.hasOwn(c,'appearanceLibraryChange')){
    if(!exactObject(c,['appearanceLibraryChange']))throw Error('Review exactly one named appearance change.');
    return changeAppearanceLibrary(current,c.appearanceLibraryChange);
  }
  if(Object.hasOwn(c,'appearanceImport')){
    if(!exactObject(c,['appearanceImport'])||!exactObject(c.appearanceImport,['text','approved'])||c.appearanceImport.approved!==true)
      throw Error('Approve exactly one appearance profile without any additional changes.');
    const {profile}=parseAppearance(c.appearanceImport.text);
    return normalize({...current,aesthetic:profile.aesthetic,districtAesthetics:profile.districtAesthetics},current);
  }
  const districtAesthetics=districtMap(current.districtAesthetics);
  const rule=c.districtAesthetic;
  if(rule&&Object.hasOwn(rule,'district')&&Object.hasOwn(rule,'preset')&&AESTHETIC_DISTRICTS.includes(rule.district)){
    if(rule.preset===null)delete districtAesthetics[rule.district];
    else if(CHOICES.aesthetic.includes(rule.preset))districtAesthetics[rule.district]=rule.preset;
  }
  const next = normalize({ ...current, ...c, districtAesthetics, appearanceLibrary:appearanceLibrary(current.appearanceLibrary), powerProfile:normalizePowerProfile(current.powerProfile), sound: { ...current.sound, ...(c.sound && typeof c.sound === 'object' ? c.sound : {}) } }, current);
  if (lowPower) for (const key of Object.keys(PI_LOW_POWER)) next[key] = current[key];
  return next;
}

function load(dir) {
  try { return normalize(JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'))); }
  catch { return normalize(); }
}

// Resolve permitted parent aliases (e.g. /var on macOS), but never accept
// the profile directory itself as a symlink. Capture the physical identity.
const displayError=()=>Error('Display profile unavailable or changed.');
const sameDirectory=(a,b)=>a.isDirectory()&&b.isDirectory()&&a.dev>=0n&&a.ino>0n&&a.dev===b.dev&&a.ino===b.ino;
function captureDisplayRoot(dir){
  const requested=path.resolve(dir),first=fs.lstatSync(requested,{bigint:true}),root=fs.realpathSync(requested),actual=fs.lstatSync(root,{bigint:true});
  if(!sameDirectory(first,actual))throw displayError();
  return Object.freeze({requested,root,dev:actual.dev,ino:actual.ino});
}
function assertDisplayRoot(scope){
  const now=captureDisplayRoot(scope.requested);if(now.root!==scope.root||now.dev!==scope.dev||now.ino!==scope.ino)throw displayError();return now;
}
const ordinaryFile=s=>s.isFile()&&s.nlink===1n&&s.dev>=0n&&s.ino>0n;
const ownFile=(a,b)=>ordinaryFile(a)&&ordinaryFile(b)&&a.dev===b.dev&&a.ino===b.ino;
const exactFile=(a,b)=>ownFile(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
function fileState(file){try{const s=fs.lstatSync(file,{bigint:true});if(!ordinaryFile(s))throw displayError();return s;}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function sameTarget(a,b){return a===null&&b===null||a!==null&&b!==null&&exactFile(a,b);}
// Written to a uniquely created private temporary file, with owned identity
// and target checks before rename. Refuse aliases, do not clean up a name
// replaced by someone else. This is not an OS-level same-user race sandbox.
function save(dir, prefs, beforeReplace = null) {
  const value=normalize(prefs),bytes=Buffer.from(JSON.stringify(value,null,2)+'\n','utf8');fs.mkdirSync(dir,{recursive:true});
  const scope=captureDisplayRoot(dir),file=path.join(scope.root,FILE),target=fileState(file);
  const tmp=file+'.'+randomUUID()+'.tmp';let fd=null,owned=null,renamed=false;
  try{
    fd=fs.openSync(tmp,'wx',0o600);owned=fs.fstatSync(fd,{bigint:true});if(!ordinaryFile(owned))throw displayError();
    fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);
    const finished=fs.fstatSync(fd,{bigint:true});if(!ownFile(owned,finished))throw displayError();
    fs.closeSync(fd);fd=null;assertDisplayRoot(scope);
    // Windows may finalize write metadata when the writer closes. Pin the
    // actual post-close identity and check the exact bytes, not timestamps
    // captured while that handle was still open. Bound reads to the value
    // already produced by our normalizer plus a single excess byte.
    const tempNow=fileState(tmp);if(!tempNow||!ownFile(finished,tempNow)||tempNow.size!==BigInt(bytes.length)||fs.realpathSync(tmp)!==tmp)throw displayError();
    fd=fs.openSync(tmp,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
    if(!exactFile(tempNow,fs.fstatSync(fd,{bigint:true})))throw displayError();
    const check=Buffer.alloc(bytes.length+1);let total=0;
    while(total<check.length){const n=fs.readSync(fd,check,total,check.length-total,null);if(!n)break;total+=n;}
    if(total!==bytes.length||!bytes.equals(check.subarray(0,total))||!exactFile(tempNow,fs.fstatSync(fd,{bigint:true})))throw displayError();
    fs.closeSync(fd);fd=null;assertDisplayRoot(scope);
    const verified=fileState(tmp);if(!verified||!exactFile(tempNow,verified)||fs.realpathSync(tmp)!==tmp||!sameTarget(target,fileState(file)))throw displayError();
    if(beforeReplace!==null){
      if(typeof beforeReplace!=='function'||beforeReplace()!==true)throw displayError();
      assertDisplayRoot(scope);
      const pending=fileState(tmp);if(!pending||!exactFile(verified,pending)||fs.realpathSync(tmp)!==tmp||!sameTarget(target,fileState(file)))throw displayError();
    }
    fs.renameSync(tmp,file);assertDisplayRoot(scope);
    const committed=fileState(file);if(!committed||!ownFile(finished,committed)||finished.size!==committed.size)throw displayError();
    renamed=true;return value;
  }finally{
    if(fd!==null)try{fs.closeSync(fd);}catch{}
    if(!renamed&&owned)try{assertDisplayRoot(scope);const tempNow=fileState(tmp);if(tempNow&&ownFile(owned,tempNow))fs.unlinkSync(tmp);}catch{/* leave uncertain/replaced names alone */}
  }
}

module.exports = { FILE, CHOICES, CUES, AESTHETIC_DISTRICTS, DEFAULTS, DESKTOP_APP_IDS, appearanceText, parseAppearance, normalize, forSession, merge, load, save, powerProfilePlan, changePowerProfile, POWER_PROFILE_FORMAT, captureDisplayRoot, assertDisplayRoot };
