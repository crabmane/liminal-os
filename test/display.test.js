'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const display = require('../src/core/display');
const { removeLater } = require('./tempdir');

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-display-')); removeLater(d); return d; };

test('display choices: defaults, every field checked, unknown keys dropped', () => {
  assert.deepEqual(display.normalize(), { ...display.DEFAULTS, sound: { ...display.DEFAULTS.sound } });
  assert.deepEqual(display.normalize(null), display.normalize());
  assert.equal(display.normalize().lighting, 'local');
  const odd = display.normalize({ motion: 'spin', effects: 'ultra', lighting: 'noon', scale: 175, gpu: true, theme: 'x',
    sound: { on: 'yes', volume: 101, approval: 0, extra: 1 } });
  assert.deepEqual(odd, display.normalize());
  const good = display.normalize({ motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, gpu: 'off',
    sound: { on: true, volume: 35, approval: false, done: true, failed: false } });
  assert.deepEqual(good, { motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, gpu: 'off', idleMinutes: 5, aesthetic: 'classic',
    sound: { on: true, volume: 35, approval: false, done: true, failed: false }, districtAesthetics: {}, appearanceLibrary: [], desktopPins: [], finderShortcut:'standard', powerProfile:null });
  assert.equal(display.normalize({ scale: '125' }).scale, 100, 'a number as text is not a size');
  assert.equal(display.normalize({ sound: { volume: 12.5 } }).sound.volume, 50);
});

test('display choices: a change keeps the rest, and a bad value keeps what was there', () => {
  const now = display.normalize({ motion: 'reduce', lighting: 'dusk', sound: { on: true, volume: 30 } });
  const next = display.merge(now, { effects: 'balanced', sound: { done: false } });
  assert.equal(next.motion, 'reduce');
  assert.equal(next.lighting, 'dusk');
  assert.equal(next.effects, 'balanced');
  assert.deepEqual(next.sound, { on: true, volume: 30, approval: true, done: false, failed: true });
  const bad = display.merge(now, { motion: 'wobble', sound: { volume: -4 } });
  assert.equal(bad.motion, 'reduce', 'a bad motion keeps the current one');
  assert.equal(bad.sound.volume, 30, 'a bad volume keeps the current one');
  assert.deepEqual(display.merge(now, 'nonsense'), now);
});

test('display choices are saved whole beside the worlds and read back', (t) => {
  const dir = tmp(t);
  assert.deepEqual(display.load(dir), display.normalize(), 'no file: defaults');
  const saved = display.save(dir, { effects: 'low', scale: 125, sound: { on: true }, junk: 1 });
  assert.equal(saved.effects, 'low');
  assert.equal('junk' in saved, false);
  const file = path.join(dir, display.FILE);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), saved);
  assert.deepEqual(display.load(dir), saved);
  display.save(dir, { lighting: 'night' });
  assert.equal(display.load(dir).lighting, 'night', 'an existing fixed preference stays fixed');
  display.save(dir, { lighting: 'local' });
  assert.equal(display.load(dir).lighting, 'local');
  assert.deepEqual(fs.readdirSync(dir), [display.FILE], 'no temporary file left behind');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  fs.writeFileSync(file, '{ not json');
  assert.deepEqual(display.load(dir), display.normalize(), 'a broken file: defaults');
});

test('built-in aesthetics persist, reject arbitrary values and restore Classic', async (t) => {
  const dir = tmp(t);
  const document = { documentElement: { dataset: {} } };
  const old = globalThis.document;
  globalThis.document = document;
  try {
    const { applyDisplay } = await import('../src/ui/comfort.mjs');
    const prefs = display.load(dir);
    assert.equal(prefs.aesthetic, 'classic');
    for (const aesthetic of [...display.CHOICES.aesthetic.slice(1), 'classic']) {
      const selected = display.merge({ ...prefs, motion: 'reduce', effects: 'low' }, { aesthetic });
      display.save(dir, selected);
      assert.deepEqual(display.load(dir), selected);
      applyDisplay(display.load(dir));
      assert.equal(document.documentElement.dataset.aesthetic, aesthetic);
      assert.equal(document.documentElement.dataset.motion, 'reduce');
      assert.equal(document.documentElement.dataset.effects, 'low');
      assert.equal(display.merge(selected, { aesthetic: 'url(https://invalid)' }).aesthetic, aesthetic);
      assert.equal(selected.sound.on, false);
    }
  } finally { if (old === undefined) delete globalThis.document; else globalThis.document = old; }
});

test('all six built-in CSS palettes meet key foreground and edge contrast ratios', () => {
  const css=fs.readFileSync(path.join(__dirname,'../src/ui/style.css'),'utf8');
  const luminance=hex=>{
    const channels=hex.match(/\w{2}/g).map(x=>parseInt(x,16)/255)
      .map(x=>x<=0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4);
    return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
  };
  const ratio=(a,b)=>{
    const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
    return (values[0]+0.05)/(values[1]+0.05);
  };
  const common=css.split(':root[data-aesthetic]:not([data-aesthetic="classic"]) {')[1]?.split('}')[0];
  const cyan=common?.match(/--cyan:#([0-9a-f]{6})!important/)?.[1];
  assert.equal(cyan,'5ff0e6','fixed station queue/running cyan');
  assert.ok(css.includes('html.plugin-theme:where(:not([data-aesthetic]),[data-aesthetic="classic"])'));
  assert.ok(css.includes(':is(.eyebrow,.brand small,.dock-note) {color:var(--muted)}'));
  for(const id of display.CHOICES.aesthetic.slice(1)){
    const block=css.split(':root[data-aesthetic="'+id+'"] {')[1]?.split('}')[0];
    assert.ok(block,id+' CSS palette missing');
    const values=Object.fromEntries([...block.matchAll(/--([a-z-]+):#([0-9a-f]{6})/g)].map(x=>[x[1],x[2]]));
    values.cyan=cyan;
    for(const backdrop of ['bg','aesthetic-mast','aesthetic-desk','aesthetic-halo']){
      for(const ink of ['fg','muted','accent','green','cyan','edge']){
        assert.ok(values[backdrop]&&values[ink],id+' missing '+ink+'/'+backdrop);
        const contrast=ratio(values[backdrop],values[ink]);
        assert.ok(contrast >= (ink==='edge'?3:4.5),id+' '+ink+'/'+backdrop+' '+contrast);
      }
    }
  }
});

test('district aesthetic rules persist across restarts and can only modify known IDs', async t=>{
  const dir=tmp(t);
  const {DISTRICTS}=await import('../src/ui/colony-map.mjs');
  assert.deepEqual(display.AESTHETIC_DISTRICTS,DISTRICTS.map(d=>d.id));
  const initial=display.normalize({aesthetic:'rain-archive',effects:'low'});
  const add=(p,district,preset)=>display.merge(p,{districtAesthetic:{district,preset}});
  let p=add(initial,'mall','midnight-ballroom');
  p=add(p,'nexus','classic');
  assert.deepEqual(p.districtAesthetics,{nexus:'classic',mall:'midnight-ballroom'});
  for(const id of ['../outside','constructor','__proto__','unknown'])assert.deepEqual(add(p,id,'classic'),p);
  assert.deepEqual(add(p,'mall','url(http://bad)'),p);
  assert.deepEqual(display.merge(p,{districtAesthetics:{}}),p,'whole-map replacements not allowed');
  display.save(dir,p);
  assert.deepEqual(display.load(dir),p);
  const {applyDisplay,applyDistrictAesthetic}=await import('../src/ui/comfort.mjs');
  const old=globalThis.document;globalThis.document={documentElement:{dataset:{}}};
  try{
    applyDisplay(display.load(dir));
    const theme=id=>{applyDistrictAesthetic(id);return globalThis.document.documentElement.dataset.aesthetic;};
    assert.equal(theme('mall'),'midnight-ballroom');
    assert.equal(theme('nexus'),'classic');
    assert.equal(theme('industrial'),'rain-archive');
    assert.equal(theme(null),'rain-archive');
    p=add(display.load(dir),'mall',null);
    display.save(dir,p);applyDisplay(display.load(dir));
    assert.equal(theme('mall'),'rain-archive');
    assert.equal(theme('nexus'),'classic');
    assert.equal(display.load(dir).effects,'low');
  }finally{applyDistrictAesthetic(null);if(old===undefined)delete globalThis.document;else globalThis.document=old;}
  assert.deepEqual(display.normalize({districtAesthetics:JSON.parse('{"__proto__":"classic","bogus":"classic","mall":"bogus","nexus":"classic"}')}).districtAesthetics,{nexus:'classic'});
});

test('portable appearance text validates canonically and atomically replaces only appearance on disk', t=>{
  const dir=tmp(t);
  const original=display.normalize({aesthetic:'corporate-dystopia',districtAesthetics:{archive:'classic'},motion:'reduce',
    effects:'low',lighting:'dusk',scale:150,gpu:'off',desktopPins:['office'],sound:{on:true,volume:15}});
  display.save(dir,original);
  const canonical=display.appearanceText(display.normalize({aesthetic:'frutiger-aero',districtAesthetics:{mall:'classic',nexus:'midnight-ballroom'}}));
  const before=fs.readFileSync(path.join(dir,display.FILE),'utf8');
  const reviewed=display.parseAppearance(canonical);
  assert.deepEqual(reviewed.profile,{schema:1,aesthetic:'frutiger-aero',districtAesthetics:{nexus:'midnight-ballroom',mall:'classic'}});
  assert.equal(display.parseAppearance(canonical.replaceAll('\n','\r\n')).canonical,canonical);
  assert.equal(fs.readFileSync(path.join(dir,display.FILE),'utf8'),before,'preview is read-only');
  const apply=(text,approved=true,extras={})=>display.save(dir,display.merge(display.load(dir),{appearanceImport:{text,approved},...extras}));
  const malformed=[null,{},[],false,'x'.repeat(4097),'[1,2]',canonical.replace('"schema": 1','"schema": 2'),
    canonical.replace('"schema": 1','"schema": 1, "schema": 1'),
    canonical.replace('"mall": "classic"','"mall": "classic", "mall": "classic"'),
    canonical.replace('"mall": "classic"','"__proto__": "classic"'),
    canonical.replace('"mall": "classic"','"../outside": "classic"'),
    canonical.replace('"mall": "classic"','"mall": "url(https://outside)"'),
    canonical.replace('"aesthetic": "frutiger-aero"','"aesthetic": "red"'),
    canonical.replace('"aesthetic": "frutiger-aero"','"aesthetic": "frutiger-aero", "sound": {}'),
    canonical.replace('"districtAesthetics": {','"districtAesthetics": null, "other": {'),
    JSON.stringify(reviewed.profile),canonical.replace('    "mall": "classic"','    "mall": { "asset": "path" }')];
  for(const input of malformed){
    assert.throws(()=>display.parseAppearance(input));
    assert.throws(()=>apply(input));
    assert.equal(fs.readFileSync(path.join(dir,display.FILE),'utf8'),before);
  }
  for(const invalid of [false,undefined,null,'true'])assert.throws(()=>apply(canonical,invalid===undefined?false:invalid));
  assert.throws(()=>apply(canonical,true,{motion:'full'}));
  assert.throws(()=>display.merge(original,{appearanceImport:{text:canonical,approved:true,file:'/tmp/x'}}));
  assert.equal(fs.readFileSync(path.join(dir,display.FILE),'utf8'),before);
  assert.deepEqual(apply(canonical),{...original,aesthetic:'frutiger-aero',districtAesthetics:{nexus:'midnight-ballroom',mall:'classic'}});
  assert.equal(display.appearanceText(display.load(dir)),canonical);
  const allRules=Object.fromEntries(display.AESTHETIC_DISTRICTS.map(id=>[id,'classic']));
  assert.deepEqual(display.parseAppearance(display.appearanceText(display.normalize({districtAesthetics:allRules}))).profile.districtAesthetics,allRules);
  const reset=display.appearanceText(display.normalize());
  assert.deepEqual(apply(reset),{...original,aesthetic:'classic',districtAesthetics:{}});
  assert.deepEqual(display.load(dir),{...original,aesthetic:'classic',districtAesthetics:{}});
});

test('named appearance library is bounded, atomically persisted and does not modify other preferences', t=>{
  const dir=tmp(t), original=display.normalize({aesthetic:'rain-archive',districtAesthetics:{mall:'classic'},motion:'reduce',scale:125,sound:{on:true,volume:12},desktopPins:['office']});
  display.save(dir,original);
  const canonical=display.appearanceText(original);
  const action=(request,extras={})=>display.save(dir,display.merge(display.load(dir),{appearanceLibraryChange:request,...extras}));
  const save={op:'save',label:'Rain Night',expectedText:canonical,approved:true};
  const file=path.join(dir,display.FILE), before=fs.readFileSync(file,'utf8');
  for(const invalid of [{...save,label:'../path'},{...save,label:'  Name'},{...save,label:'x'.repeat(49)},{...save,label:'<svg>'},
    {...save,approved:false},{...save,expectedText:canonical+' '},{...save,expectedText:display.appearanceText(display.normalize())},{...save,extra:{}},null]){
    assert.throws(()=>action(invalid));
    assert.equal(fs.readFileSync(file,'utf8'),before);
  }
  assert.throws(()=>action(save,{motion:'full'}));
  const saved=action(save);
  assert.deepEqual(saved,{...original,appearanceLibrary:[{label:'Rain Night',text:canonical}]});
  assert.throws(()=>action({...save,label:'rain night'}));
  assert.deepEqual(display.merge(saved,{appearanceLibrary:[]}),saved,'arbitrary library replacement rejected');
  const newLook=display.merge(saved,{aesthetic:'frutiger-aero',districtAesthetic:{district:'mall',preset:null}});
  display.save(dir,newLook);
  const rename={op:'rename',label:'Rain Night',newLabel:'Archive shift',expectedText:canonical,approved:true};
  assert.throws(()=>action({...rename,expectedText:display.appearanceText(newLook)}));
  const renamed=action(rename);
  assert.deepEqual(renamed,{...newLook,appearanceLibrary:[{label:'Archive shift',text:canonical}]});
  assert.throws(()=>action({op:'apply',label:'Rain Night',expectedText:canonical,approved:true}),'old name is stale');
  const applied=action({op:'apply',label:'Archive shift',expectedText:canonical,approved:true});
  assert.deepEqual(applied,{...original,appearanceLibrary:renamed.appearanceLibrary});
  assert.throws(()=>action({op:'remove',label:'Archive shift',expectedText:canonical,approved:false}));
  const removed=action({op:'remove',label:'Archive shift',expectedText:canonical,approved:true});
  assert.deepEqual(removed,original);
  for(let i=1;i<=32;i++)action({...save,label:'Profile '+i});
  assert.equal(display.load(dir).appearanceLibrary.length,32);
  assert.throws(()=>action({...save,label:'Profile 33'}));
  const profile=display.load(dir);
  assert.deepEqual(display.normalize({...profile,appearanceLibrary:[...profile.appearanceLibrary,{label:'Overflow',text:canonical}]}).appearanceLibrary,[]);
  assert.deepEqual(display.normalize({...profile,appearanceLibrary:[{label:'x',text:canonical},{label:'X',text:canonical}]}).appearanceLibrary,[]);
  assert.deepEqual(display.normalize({...profile,appearanceLibrary:[{label:'x',text:'{"schema":1}'}]}).appearanceLibrary,[]);
  assert.equal(display.load(dir).appearanceLibrary.length,32);
});
test('idle delay survives restart and ignores unsupported values', t => {
  const dir = tmp(t);
  for (const idleMinutes of [0,1,3,5,10,15,30]) {
    display.save(dir, { idleMinutes });
    const prefs = display.load(dir);
    assert.equal(prefs.idleMinutes, idleMinutes);
    for (const invalid of [-1, 2, '10', null, Infinity]) {
      assert.equal(display.merge(prefs, { idleMinutes: invalid }).idleMinutes, idleMinutes);
    }
  }
});
