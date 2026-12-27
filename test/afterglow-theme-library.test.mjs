import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';

const require=createRequire(import.meta.url);
const {HarnessHub}=require('../src/harness/desktop.js');
const {Harness}=require('../src/harness');
const P=require('../src/harness/plugins');
const display=require('../src/core/display');
const {tempDir}=require('./tempdir');
const ID='afterglow-theme-library';
const packageFiles=P.readPackage(path.join(P.CATALOG,ID));
const manifest=P.validate(packageFiles);
const names=['Vintage Hotel','Retro Computing','Dark Urban Fantasy','Japanese City Pop','Dreamcore'];
const until=async(ok,label)=>{for(let i=0;i<400;i++){const v=ok();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail(label);};

test('five palette-only themes have readable text, status and border pairs',()=>{
  assert.deepEqual([...packageFiles.keys()],[P.MANIFEST]);
  assert.deepEqual(manifest.permissions,[]);
  assert.deepEqual(manifest.capabilities,['themes']);
  assert.deepEqual(Object.keys(manifest.contributes),['themes']);
  assert.deepEqual(manifest.contributes.themes.map(t=>t.name),names);
  for(const {colors} of manifest.contributes.themes){
    for(const foreground of ['fg','muted','accent','cyan','green'])
      for(const background of ['bg','panel','panel2'])assert.ok(P.contrast(colors[foreground],colors[background])>=4.5,[foreground,background]);
    for(const bg of ['bg','panel','panel2'])assert.ok(P.contrast(colors.edge,colors[bg])>=3);
    assert.ok(P.contrast('#1a1405',colors.accent)>=4.5,'primary button');
  }
  const css=fs.readFileSync(new URL('../src/ui/style.css',import.meta.url),'utf8');
  assert.match(css,/html\.plugin-theme:where\(:not\(\[data-aesthetic\]\),\[data-aesthetic="classic"\]\) button:where\(:not\(\.primary,\.stop\)\)/);
  assert.match(css,/:root\[data-aesthetic\]:not\(\[data-aesthetic="classic"\]\)\s*\{[^}]*--panel:var\(--aesthetic-desk\)!important/);
  for(const preset of display.CHOICES.aesthetic.slice(1)){
    const match=css.match(new RegExp(':root\\[data-aesthetic="'+preset+'"\\]\\s*\\{([^}]+)'));
    assert.ok(match,preset);
    for(const key of ['bg','fg','muted','edge','accent','green'])assert.match(match[1],new RegExp('--'+key+':#[0-9a-f]{6}!important'));
  }
});
test('reviewed digest, durable selection and retained-version rollback use actual plugin runtime',t=>{
  const h=new Harness(path.join(tempDir('afterglow-rollback-'),'harness'));
  t.after(()=>h.close());
  const cat=h.plugins.catalog().find(c=>c.catalogId===ID);
  assert.throws(()=>h.plugins.install(h.plugins.catalogPackage(ID),{digest:'f'.repeat(64),source:'catalog'}),/not the one you reviewed/);
  h.plugins.install(h.plugins.catalogPackage(ID),{digest:cat.digest,source:'catalog'});
  const key=ID+'/vintage-hotel';
  h.plugins.setTheme(key);
  const fixture=new Map(packageFiles);
  const newer=JSON.parse(fixture.get(P.MANIFEST));
  newer.version='1.0.1';
  fixture.set(P.MANIFEST,Buffer.from(JSON.stringify(newer)));
  h.plugins.install(fixture,{digest:P.digestOf(fixture),source:'folder'});
  h.plugins.rollback(ID,'1.0.0');
  assert.equal(h.plugins.theme().key,key);
  assert.equal(h.plugins.info(ID).version,'1.0.0');
});
test('real Station Plugin Store reviews and installs; fixed/Classic precedence, disable and remove',async t=>{
  keepGlobals(t,'window','document');
  const dir=tempDir('afterglow-theme-');
  const hub=new HarnessHub({send:()=>{}});
  t.after(()=>hub.closeAll());
  const w={id:'afterglow-world',root:dir,paused:false};
  const actions=hub.actions(()=>w);
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  const calls=[];
  let prefs=display.normalize();
  const displayView=()=>({prefs,appearance:display.appearanceText(prefs),gpu:{drawing:true}});
  window.mall={
    call:async(name,...args)=>{
      calls.push(name);
      if(name==='summary')return {worldId:w.id,worldLabel:'Local',projects:[],receipts:[],jobs:[],paused:false,events:[]};
      if(name==='displayGet')return displayView();
      if(name==='displaySet'){prefs=display.merge(prefs,args[0]);return displayView();}
      if(name==='presenceGet')return {prefs:{on:false,world:false},available:false,state:'off',code:0,preview:{plain:['a'],world:['b']}};
      if(name in actions)return actions[name](...args);
      throw Error('Unexpected '+name);
    },onUpdate:()=>{},onHarness:()=>{},
  };
  await import('../src/ui/app.mjs?afterglow');
  const panel=document.getElementById('panel'),root=document.documentElement;
  const btn=(scope,label)=>[...scope.querySelectorAll('button')].find(b=>b.textContent===label);
  const launch=async id=>{
    document.getElementById('desktop-open').click();
    const launch=await until(()=>panel.querySelector('[data-launch-app='+id+']'),'desktop '+id);
    launch.click();
  };
  await launch('market');
  const catalog=()=>panel.querySelector('[data-catalog="'+ID+'"]');
  const installed=()=>panel.querySelector('[data-plugin="'+ID+'"]');
  await until(catalog,'catalog pack');
  assert.match(catalog().textContent,/palette-only/);
  btn(catalog(),'Review and install…').click();
  await until(()=>btn(catalog(),'Install now'),'review shown');
  assert.match(catalog().textContent,/Nothing: it runs no code/);
  assert.match(catalog().textContent,/Fingerprint [0-9a-f]{16}/);
  assert.equal(actions.harnessPlugins().installed.length,0);
  btn(catalog(),'Install now').click();
  await until(installed,'installed via reviewed digest');
  assert.equal(actions.harnessPlugins().installed[0].enabled,true);
  assert.deepEqual(actions.harnessPlugins().themes.map(t=>t.name),names);
  const choose=async(id)=>{
    const select=panel.querySelector('select[aria-label="Colour theme"]');
    for(const o of select.options)o.selected=false;
    [...select.options].find(o=>o.value===ID+'/'+id).selected=true;
    select.dispatchEvent(new window.Event('change'));
    await until(()=>actions.harnessPlugins().theme?.key===ID+'/'+id,'saved theme');
    await until(()=>root.classList.contains('plugin-theme'),'CSS class');
  };
  await choose('vintage-hotel');
  const hotel=manifest.contributes.themes[0].colors;
  assert.equal(root.style.getPropertyValue('--bg'),hotel.bg);
  await launch('settings');
  const selectPreset=async id=>{
    const input=await until(()=>panel.querySelector('#display-aesthetic-'+id),'preset control');
    input.checked=true;input.dispatchEvent(new window.Event('change'));
    await until(()=>root.dataset.aesthetic===id,'preset applied');
  };
  await selectPreset('midnight-ballroom');
  assert.equal(actions.harnessPlugins().theme.key,ID+'/vintage-hotel');
  assert.equal(root.style.getPropertyValue('--bg'),hotel.bg,'selected plugin retained underneath important fixed preset');
  await selectPreset('classic');
  assert.equal(root.style.getPropertyValue('--bg'),hotel.bg);
  await launch('market');await until(installed,'return to store');
  btn(installed(),'Turn off').click();
  await until(()=>actions.harnessPlugins().theme===null&&!root.classList.contains('plugin-theme'),'disable removes theme');
  await until(()=>btn(installed(),'Turn on'),'disabled controls');
  btn(installed(),'Turn on').click();
  await until(()=>actions.harnessPlugins().themes.length===5,'enable');
  await until(()=>panel.querySelector('select[aria-label="Colour theme"]'),'theme selector');
  await choose('dreamcore');
  await until(()=>btn(installed(),'Remove…'),'remove ready');
  btn(installed(),'Remove…').click();
  await until(()=>btn(installed(),'Remove Afterglow Theme Library and its kept versions'),'remove confirmation');
  btn(installed(),'Remove Afterglow Theme Library and its kept versions').click();
  await until(()=>actions.harnessPlugins().installed.length===0&&!root.classList.contains('plugin-theme'),'removed');
  assert.equal(actions.harnessPlugins().theme,null);
  assert.deepEqual(actions.harnessPlugins().themes,[]);
  assert.ok(!root.style.getPropertyValue('--bg'));
  assert.ok(!calls.some(c=>/PluginTry|InstallFolder|harnessTaskCreate/.test(c)));
});
