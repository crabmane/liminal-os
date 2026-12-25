import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parseHTML} from 'linkedom';
import {keepGlobals} from './dom.mjs';

const require=createRequire(import.meta.url);
const {OrganizationRegistry}=require('../src/core/organizations.js');
const {Multiverse}=require('../src/core/multiverse.js');
const {organizationRecoveryApi}=require('../src/desktop/organization-recovery-api.js');
const {tempDir}=require('./tempdir.js');
const display=require('../src/core/display.js');
const until=async (fn,label)=>{
  for(let i=0;i<400;i++){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,5));}
  assert.fail(label);
};

test('Nexus and Station desktop enter the real HQ panel; registry operations persist but selection does not switch current operational profile',async t=>{
  keepGlobals(t,'window','document');
  const root=tempDir('liminal-enterprise-ui-');
  const registry=new OrganizationRegistry(root);
  const activeId=registry.selectedId, profile=registry.profileFor(activeId);
  const worlds=new Multiverse(profile);
  t.after(()=>worlds.close());
  const project=worlds.active.claim('single');
  const {window}=parseHTML(fs.readFileSync(new URL('../src/ui/index.html',import.meta.url),'utf8'));
  Object.assign(globalThis,{window,document:window.document});
  window.Element.prototype.focus=function(){};
  let allowSelect=false;
  const view=()=>{
    const state=registry.list();
    return {activeId,selectedId:state.selectedId,organizations:state.organizations.map(org=>org.id===activeId?org:
      {id:org.id,name:org.name,legacy:org.legacy})};
  };
  const exports=tempDir('liminal-enterprise-recovery-ui-');
  const recovery=organizationRecoveryApi({registry,activeId,worlds:()=>worlds,
    chooseExport:async()=>fs.realpathSync(exports),
    chooseImport:async()=>path.join(fs.realpathSync(exports),fs.readdirSync(exports)[0]),
    confirm:async()=>true});
  const calls=[];
  window.mall={
    call:async(name,...args)=>{
      calls.push(name);
      switch(name){
        case 'summary':return {...worlds.active.summary(),worldId:worlds.activeId,worldLabel:'Original'};
        case 'displayGet':return {prefs:display.load(profile),gpu:{drawing:true}};
        case 'organizationsList':return view();
        case 'organizationsCreate':registry.create(args[0]);return view();
        case 'organizationsUpdate':assert.equal(args[0],activeId);registry.update(...args);return view();
        case 'organizationsSelect':if(allowSelect)registry.select(args[0]);return view();
        case 'organizationsExport':return recovery.organizationsExport(...args);
        case 'organizationsRecover':return recovery.organizationsRecover(...args);
        default:throw Error('unavailable fixture capability '+name);
      }
    },
    onUpdate:()=>{},onHarness:()=>{},
  };
  await import('../src/ui/app.mjs?enterprise-ui');
  const panel=document.getElementById('panel');
  const findButton=label=>[...panel.querySelectorAll('button')].find(b=>b.textContent===label);
  (await until(()=>findButton('Executive Headquarters'),'physical Nexus HQ button')).click();
  await until(()=>panel.querySelector('.enterprise-headquarters'),'open real HQ');
  assert.match(panel.textContent,/Current organization/);
  assert.match(panel.textContent,/No organization change is pending/);
  findButton('Automation Plant').click();
  await until(()=>panel.querySelector('h2')?.textContent==='Automation Plant · agent workflows','HQ opens existing Automation Plant');
  document.getElementById('desktop-open').click();
  await until(()=>findButton('Executive Headquarters'),'HQ launcher');
  findButton('Executive Headquarters').click();
  await until(()=>panel.querySelector('.enterprise-headquarters'),'return to real HQ');
  document.querySelector('#enterprise-edit-name').value='Original Works';
  document.querySelector('#enterprise-edit-mission').value='Original mission';
  findButton('Save business profile').click();
  await until(()=>panel.textContent.includes('Original Works')&&registry.list().organizations[0].name==='Original Works','saved current profile');
  document.querySelector('#enterprise-create-name').value='Second <b>Works</b>';
  document.querySelector('#enterprise-create-objectives').value='Separate business notes';
  findButton('Create organization').click();
  await until(()=>panel.textContent.includes('Second <b>Works</b>'),'new real registry record');
  const newRecord=registry.list().organizations.find(org=>!org.legacy);
  assert.equal(newRecord.objectives,'Separate business notes');
  assert.doesNotMatch(panel.textContent,/Separate business notes/,'inactive business profile is not displayed');
  assert.equal(registry.selectedId,activeId);
  assert.equal(panel.querySelector('b'),null,'plain text not injected markup');
  const selectChoice=()=>{
    const choice=panel.querySelector('[aria-label="Organization for next launch"]');
    // Linkedom select.value setter support varies; use its selected option.
    for(const option of choice.options)option.selected=option.value===newRecord.id;
    assert.equal(choice.value,newRecord.id);
    findButton('Choose for next launch…').click();
  };
  selectChoice();
  await until(()=>document.getElementById('notice').textContent.includes('cancelled'),'cancellation surfaced');
  assert.equal(registry.selectedId,activeId);
  allowSelect=true;
  selectChoice();
  await until(()=>panel.textContent.includes('Another organization is selected'),'pending selection displayed');
  assert.equal(registry.selectedId,newRecord.id);
  assert.equal(new OrganizationRegistry(root).selectedId,newRecord.id);
  assert.equal(worlds.active.summary().projects[0].id,project.id,'running world stays in original profile');
  assert.equal(fs.existsSync(path.join(registry.profileFor(newRecord.id),'mall.db')),false,'no automatic initialization/dispatch in pending profile');
  document.getElementById('desktop-open').click();
  await until(()=>panel.querySelector('.station-desktop'),'station desktop');
  findButton('Executive Headquarters').click();
  await until(()=>panel.querySelector('.enterprise-headquarters'),'desktop HQ route');
  assert.match(panel.textContent,/Another organization is selected/);
  findButton('Export selected-world backup…').click();
  await until(()=>document.getElementById('notice').textContent.includes('Verified selected-world backup saved'),'exported real local world');
  panel.querySelector('#enterprise-recovery-name').value='Recovered UI';
  findButton('Recover into new organization…').click();
  await until(()=>panel.textContent.includes('Recovered UI')&&registry.list().organizations.some(o=>o.name==='Recovered UI'),'real recovery in HQ');
  const restored=registry.list().organizations.find(o=>o.name==='Recovered UI');
  assert.equal(restored.name,'Recovered UI');assert.equal(registry.selectedId,newRecord.id);
  const restoredWorlds=new Multiverse(registry.profileFor(restored.id));
  try{assert.equal(restoredWorlds.active.summary().projects[0].id,project.id);assert.ok(restoredWorlds.active.isPaused());}
  finally{restoredWorlds.close();}
  assert.equal(calls.filter(name=>name==='organizationsSelect').length,2);
});
