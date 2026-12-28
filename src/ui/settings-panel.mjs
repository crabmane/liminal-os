// Comfort and display: motion, effects, light, size, sound cues and the graphics card, for this
// computer and every world on it. Each choice is saved in the main process as it changes and applied
// at once; the panel is not redrawn, so focus stays on the control the user just used.
import { applyDisplay, currentAestheticDistrict, playCue } from './comfort.mjs';
import {FINDER_SHORTCUT_CHOICES,finderShortcutMode,finderShortcutLabel} from './finder-shortcut.mjs';

import { DISTRICTS } from './colony-map.mjs';
import { radioPanel } from './dream-radio.mjs';
import {localSpeechPanel} from './local-speech-panel.mjs';
import {powerProfilePanel,validPowerProfileApplied} from './power-profile-panel.mjs';
import {appearanceReconcilePanel,validAppearanceReconcileApplied} from './appearance-reconcile-panel.mjs';

export const SHORTCUTS = Object.freeze([
  ['Ctrl / Cmd + K', 'Station Finder. Use > for apps, # for districts or @ for crew. Arrow keys select, Enter opens and Escape closes.'],
  ['C', 'Switch between the colony map and the local view'],
  ['W A S D', 'Pan the camera (hold Shift for a bigger step)'],
  ['Arrow keys', 'Colony map: move to the district in that direction. Local view: move the gold cursor one tile'],
  ['+ and −', 'Zoom in and out (the mouse wheel too)'],
  ['H or Home', 'Colony map: show the whole colony. Local view: camera back over the atrium'],
  ['E', 'Colony map: go into the selected district. Local view: enter the room under the cursor'],
  ['1 to 4', 'Colony map: show or hide a layer of the drawing (walkways, transit, service deck, hidden rooms)'],
  ['T', 'Colony map: go to the ride picker of the selected district (or to Arrive now during a ride)'],
  ['M', 'Local view: show or hide the station map'],
  ['F6', 'Move between the map, the colonists, the directory and the console (Shift+F6 goes back)'],
  ['Escape', 'Close the inspect card, then close the open panel'],
  ['?', 'Open this panel at the keyboard list'],
]);

const GROUPS = [
  ['aesthetic', 'Aesthetic Engine', [['classic', 'Classic station'], ['rain-archive', 'Rain Archive'], ['midnight-ballroom', 'Midnight Ballroom'],
    ['bossa-nova-lounge', 'Bossa Nova Lounge'], ['frutiger-aero', 'Frutiger Aero'],
    ['corporate-dystopia', 'Corporate Dystopia'], ['minimalist-productivity', 'Minimalist Productivity']]],
  ['motion', 'Motion', [['system', 'Follow this computer’s setting'], ['reduce', 'Less motion'], ['full', 'Full motion']]],
  ['effects', 'Effects', [['full', 'Full'], ['balanced', 'Balanced: the scenery holds still'], ['low', 'Low: no light pools or dust, nothing moves (good for a Raspberry Pi)']]],
  ['lighting', 'Light', [['local', 'Follow local time'], ['night', 'Night, as drawn'], ['dusk', 'Dusk: a little brighter'], ['day', 'Day: brightest, lamps off']]],
  ['idleMinutes', 'Idle screensaver · Palm Court', [[0, 'Off'], [1, '1 minute'], [3, '3 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes']]],
  ['scale', 'Size', [[100, '100%'], [125, '125%'], [150, '150%']]],
  ['finderShortcut', 'Station Finder shortcut (this window)', FINDER_SHORTCUT_CHOICES.map(value=>[value,finderShortcutLabel(value)])],
];
const CUE_LABELS = [['approval', 'When an agent waits for your approval'], ['done', 'When a task finishes'], ['failed', 'When a task fails']];
const CINEMATIC_FLAGS = ['opening', 'closing', 'tutorial', 'shortened'];
// Serialize reads after saves, including when the panel is reopened while a save
// is in flight. The actual main-process preferences, not renderer defaults, win.
const cinematicRequests = new WeakMap();
const cinematicSurfaces = new WeakMap();
function cinematicSurface(call) {
  if (!cinematicSurfaces.has(call)) cinematicSurfaces.set(call, {
    journey: null, loading: 0, saving: false, notice: '', views: new Map(), latest: null,
  });
  return cinematicSurfaces.get(call);
}
function refreshCinematicViews(surface) {
  // A passive panel redraw can be discarded while the current section has
  // focus. Keep the connected view and at most the newest unmounted section.
  for (const [section, draw] of surface.views) {
    if (!section.isConnected && section !== surface.latest) surface.views.delete(section);
    else draw();
  }
}
function queueCinematic(call, operation) {
  const pending = cinematicRequests.get(call);
  const next = pending ? pending.then(operation, operation) : operation();
  cinematicRequests.set(call, next);
  const settled = () => { if (cinematicRequests.get(call) === next) cinematicRequests.delete(call); };
  next.then(settled, settled);
  return next;
}
function checkedJourney(value) {
  if (!value || !CINEMATIC_FLAGS.every(field => typeof value[field] === 'boolean')) {
    throw Error('Arrival preferences were not returned by the local application.');
  }
  return value;
}

// Sequence display mutations across settings panel remounts. The app profile is
// device-wide; stale asynchronous snapshots must not repaint a newer choice.
let displaySequence=0, openingSequence=0;
export async function settingsPanel({ call, say, node, button, row, text, weather, previewCourt, resumeOrientation, localRadio,isCurrent=()=>true,powerProfileCurrent=()=>true,speechCurrent,speechCall,open }) {
  const out = node('div', null, { class: 'settings' });
  if(open)out.append(row(button('Local AI Setup',()=>{if(out.isConnected&&isCurrent())open('localai');})));
  const openedAt=displaySequence, opening=++openingSequence;
  const surface = cinematicSurface(call);
  // A passive redraw can be discarded by fill() while the operator is using
  // the existing section. Reuse its verified view without disrupting focus.
  // A genuine reopen (no mounted settings section) reads the disk again.
  const mounted = [...surface.views.keys()].some(section => section.isConnected);
  if (!mounted && !surface.loading) {
    surface.loading++;
    refreshCinematicViews(surface);
    void queueCinematic(call, async () => {
      try { surface.journey = checkedJourney(await call('cinematicGet')); surface.notice = ''; }
      catch { surface.journey = null; surface.notice = 'Arrival preferences unavailable. Reopen Comfort and display to try again.'; }
      finally { surface.loading--; refreshCinematicViews(surface); }
    });
  }
  let [view, presence] = await Promise.all([call('displayGet'), call('presenceGet')]);
  if(isCurrent()&&openedAt===displaySequence&&opening===openingSequence)applyDisplay(view.prefs);
  const current=()=>isCurrent()&&out.isConnected&&out.parentElement?.inert!==true;
  out.append(text('These choices are for this computer and every world on it. Each one is saved as you change it. Dream Radio queues are session only.', true));
  let displayConfirmed=true,powerDesk=null,appearanceDesk=null;
  const appearanceDistricts=DISTRICTS.map(d=>d.id),appearancePresets=GROUPS[0][2].map(x=>x[0]);
  const displayStatus=node('p',null,{'role':'status','id':'display-save-status'});
  out.append(displayStatus);
  const save = async (change,operation='displaySet',powerPlan=null) => {
    // No detached or superseded panel control is allowed to initiate a write.
    if(!current())return false;
    const sequence=++displaySequence;
    if(operation!=='displayPowerProfileApply')powerDesk?.invalidate('Display choices changed. Review the presentation tuple again.');
    if(operation!=='displayAppearanceReconcileApply')appearanceDesk?.invalidate('Display choices changed. Preview reconciliation again.');
    if(reviewed||status.textContent==='Checking appearance JSON…'){
      invalidate();status.textContent='Display preferences changed. Preview the text again.';
    }
    if(namedReviewed||namedStatus.textContent==='Checking saved appearance…'){
      invalidateNamed();namedStatus.textContent='Display preferences changed. Review the named appearance again.';
    }
    displayStatus.textContent='Saving display preference…';
    try {
      const next=await call(operation,change);
      if(operation==='displayPowerProfileApply'&&!validPowerProfileApplied(next,powerPlan))throw Error('Reviewed presentation change was not confirmed.');
      if(operation==='displayAppearanceReconcileApply'&&!validAppearanceReconcileApplied(next,powerPlan,appearanceDistricts,appearancePresets))throw Error('Reviewed appearance reconciliation was not confirmed.');
      if(sequence!==displaySequence)return false;
      applyDisplay(next.prefs);
      if(!current())return false;
      view=next;
      // Every successful authoritative view may contain changes from earlier
      // writes whose responses are still delayed. Reconcile all active controls
      // and the named library, even when this caller changed only lighting.
      displayConfirmed=true;syncConfirmedDisplay();
      displayStatus.textContent='';return true;
    }catch(e){
      if(sequence!==displaySequence)return false;
      // A failed newer write may follow a successful write whose reply is
      // delayed. Never assume the last rendered snapshot is authoritative.
      try {
        const actual=await call('displayGet');
        if(sequence!==displaySequence)return false;
        applyDisplay(actual.prefs);
        if(current()){
          view=actual;displayConfirmed=true;syncConfirmedDisplay();
          displayStatus.textContent='Change failed. Showing the saved display preferences.';
          say(e.message);
        }
      }catch{
        if(sequence===displaySequence&&current()){
          displayConfirmed=false;syncConfirmedDisplay();
          displayStatus.textContent='Change failed and saved preferences could not be confirmed. Showing the last known controls; reopen Comfort and display to check.';
          say('Could not confirm the saved display preferences.');
        }
      }
      return false;
    }
  };

  if (view.prefs.lowPower) {
    out.append(text('Low-power session · Less motion, Low effects and Night lighting are temporary. Close the app and start it normally to use your saved choices.'));
  } else {
    powerDesk=powerProfilePanel({node,row,text,button,call,current:()=>current()&&powerProfileCurrent(),getView:()=>({prefs:view.prefs,confirmed:displayConfirmed}),
      epoch:()=>displaySequence,apply:plan=>current()&&powerProfileCurrent()?save(plan.ticket,'displayPowerProfileApply',plan):Promise.resolve(false)});
    out.append(powerDesk.section);
  }
  const savedField=field=>field==='finderShortcut'?finderShortcutMode(view.prefs[field]):view.prefs[field];
  for (const [field, legend, options] of GROUPS) {
    const set = node('fieldset', null, { 'data-setting': field });
    if (view.prefs.lowPower && ['motion', 'effects', 'lighting'].includes(field)) set.disabled = true;
    set.append(node('legend', legend));
    for (const [value, label] of options) {
      const id = `display-${field}-${value}`;
      const input = node('input', null, { type: 'radio', name: 'display-' + field, id, value: String(value), checked: savedField(field) === value });
      input.addEventListener('change', () => { if (input.checked) save({ [field]: value }); });
      const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label));
      set.append(l);
    }
    if(field==='finderShortcut')set.append(text('Choose one fixed key combination or switch it off. It opens navigation only, outside typing fields. The Find button always works; no other shortcuts change.',true));
    if (field === 'idleMinutes') {
      set.append(row(button('Preview Palm Court', () => {
        if (!current() || !previewCourt?.()) say('Palm Court is unavailable. Close other dialogs or check pending approvals.');
      })), text('An endless glide through the mall after closing. Move the pointer, tap or press a key to return. Less motion and Low effects show a still view.', true));
    }
    out.append(set);
    if (field === 'lighting' && weather) out.append(weather.panel({node,button,text,row}));
  }

  const districtSet=node('fieldset',null,{'data-setting':'district-aesthetic'});
  districtSet.append(node('legend','District aesthetic overrides'),
    text('These fixed directory overrides follow the selected district or its mapped local room. They apply across worlds on this device. Unknown rooms inherit the global choice.',true));
  const district=node('select',null,{id:'aesthetic-district'});
  for(const d of DISTRICTS)district.append(node('option',d.name,{value:d.id,selected:d.id===(currentAestheticDistrict()??'nexus')}));
  const preset=node('select',null,{id:'aesthetic-district-preset'});
  preset.append(node('option','Inherit global aesthetic',{value:''}));
  for(const [id,label] of GROUPS[0][2])preset.append(node('option',label,{value:id}));
  const note=node('p',null,{'role':'status'});
  const sync=()=>{
    const selected=district.value, saved=view.prefs.districtAesthetics?.[selected];
    // Set the chosen option after clearing the previous one to avoid a transient empty selection.
    for(const o of preset.options)o.selected=false;
    const option=[...preset.options].find(o=>o.value===(saved??''));
    if(option)option.selected=true;
    note.textContent=!displayConfirmed?'Last shown district preference is unconfirmed.':saved?'Saved: '+(GROUPS[0][2].find(x=>x[0]===saved)?.[1]??saved):'Inherits the global aesthetic.';
  };
  district.addEventListener('change',sync);
  let pendingRule=false;
  const changeRule=async value=>{
    if(!current()||pendingRule)return;
    const selected=district.value;
    if(!DISTRICTS.some(d=>d.id===selected))return;
    pendingRule=true;saveRule.disabled=true;clearRule.disabled=true;
    try{
      if(await save({districtAesthetic:{district:selected,preset:value}}))sync();
    }finally{
      pendingRule=false;
      if(current()){saveRule.disabled=false;clearRule.disabled=false;}
    }
  };
  const saveRule=button('Save district aesthetic',()=>changeRule(preset.value||null));
  const clearRule=button('Clear district override',()=>changeRule(null));
  districtSet.append(node('label','District',{for:'aesthetic-district'}),district,
    node('label','Preset',{for:'aesthetic-district-preset'}),preset,
    row(saveRule,clearRule),note);
  sync();
  out.append(districtSet);
  const portable=node('fieldset',null,{'data-setting':'appearance-profile'});
  portable.append(node('legend','Portable appearance profile'),
    text('Copy only the global palette and fixed district overrides. An imported profile replaces those choices; all omitted districts inherit the new global preset. Nothing else is imported.',true));
  const exported=node('textarea',null,{id:'appearance-export',readonly:true,rows:5,'aria-label':'Exported appearance JSON'});
  const pasted=node('textarea',null,{id:'appearance-import',maxlength:4096,rows:5,'aria-label':'Paste exported appearance JSON'});
  const status=node('p',null,{role:'status',id:'appearance-profile-status'});
  const report=node('div',null,{id:'appearance-profile-preview'});
  const approved=node('input',null,{type:'checkbox',id:'appearance-profile-approved'});
  const confirmation=node('label',null,{for:'appearance-profile-approved'});
  confirmation.append(approved,document.createTextNode('Replace only the global and district appearance choices shown above.'));
  let reviewed=null,previewTurn=0,applying=false;
  const eligible=()=>current()&&!!reviewed&&reviewed.sequence===displaySequence&&reviewed.raw===pasted.value&&approved.checked&&!applying;
  const invalidate=()=>{
    reviewed=null;previewTurn++;approved.checked=false;approved.disabled=true;applyButton.disabled=true;
    report.replaceChildren();
  };
  const applyButton=button('Apply reviewed appearance',async()=>{
    if(!eligible())return;
    const reviewedText=reviewed.canonical;
    applying=true;applyButton.disabled=true;
    invalidate();
    try{
      if(await save({appearanceImport:{text:reviewedText,approved:true}})){
        syncConfirmedDisplay();
        status.textContent='Appearance profile applied. Other preferences were preserved.';
      }else if(current())status.textContent='Apply was not confirmed. See the display status and preview again before retrying.';
    }finally{applying=false;}
  });
  approved.disabled=true;applyButton.disabled=true;
  approved.addEventListener('change',()=>{applyButton.disabled=!eligible();});
  pasted.addEventListener('input',()=>{invalidate();status.textContent='Preview the changed text before applying.';});
  const exportButton=button('Export appearance text',async()=>{
    if(!current())return;
    const sequence=displaySequence;
    try{
      const fresh=await call('displayGet');
      if(!current()||sequence!==displaySequence)return;
      if(typeof fresh.appearance!=='string')throw Error('Appearance export unavailable.');
      exported.value=fresh.appearance;status.textContent='Current saved appearance text ready to copy.';
    }catch(e){if(current()&&sequence===displaySequence){exported.value='';status.textContent=e.message;}}
  });
  const previewButton=button('Preview appearance text',async()=>{
    if(!current()||applying)return;
    invalidate();
    const raw=pasted.value??'', turn=previewTurn, sequence=displaySequence;
    status.textContent='Checking appearance JSON…';
    try{
      if(raw.length>4096)throw Error('Appearance profile exceeds 4096 characters.');
      const parsed=await call('displayAppearancePreview',raw);
      if(!current()||turn!==previewTurn||sequence!==displaySequence||pasted.value!==raw)return;
      const {profile,canonical}=parsed;
      const friendly=id=>GROUPS[0][2].find(x=>x[0]===id)?.[1]??id;
      const list=node('ul');
      for(const d of DISTRICTS)list.append(node('li',d.name+': '+(Object.hasOwn(profile.districtAesthetics,d.id)?friendly(profile.districtAesthetics[d.id]):'Inherits '+friendly(profile.aesthetic))));
      report.replaceChildren(node('p','Global: '+friendly(profile.aesthetic)),list);
      reviewed={raw,canonical,sequence};
      approved.disabled=false;status.textContent='Preview only. No preferences changed.';
    }catch(e){if(current()&&turn===previewTurn&&sequence===displaySequence){status.textContent=e.message;}}
  });
  portable.append(exportButton,exported,node('label','Paste an exact export',{for:'appearance-import'}),pasted,previewButton,report,confirmation,applyButton,status);
  out.append(portable);
  appearanceDesk=appearanceReconcilePanel({node,button,row,text,call,current:()=>current()&&powerProfileCurrent(),getView:()=>({appearance:view.appearance,confirmed:displayConfirmed}),epoch:()=>displaySequence,
    apply:plan=>current()&&powerProfileCurrent()?save(plan.ticket,'displayAppearanceReconcileApply',plan):Promise.resolve(false),districts:appearanceDistricts,presets:appearancePresets});
  out.append(appearanceDesk.section);

  const named=node('fieldset',null,{'data-setting':'named-appearance-library'});
  named.append(node('legend','Named appearance library'),
    text('Keep up to 32 local snapshots of the saved global and district palettes. Saving or renaming a snapshot does not change the active appearance. Labels are local names, not paths.',true));
  const nameInput=node('input',null,{id:'appearance-library-name',maxlength:48,type:'text'});
  const selector=node('select',null,{id:'appearance-library-select'});
  const renameInput=node('input',null,{id:'appearance-library-rename',maxlength:48,type:'text'});
  const namedReport=node('div',null,{id:'appearance-library-preview'});
  const namedStatus=node('p',null,{id:'appearance-library-status',role:'status'});
  const namedApprove=node('input',null,{type:'checkbox',id:'appearance-library-approve'});
  const namedLabel=node('label',null,{for:'appearance-library-approve'});
  namedLabel.append(namedApprove,document.createTextNode('Confirm the reviewed snapshot and the exact Apply, Rename or Remove action I select.'));
  let namedReviewed=null,namedTurn=0,namedPending=false,namedApprovedRename=null;
  const namedEligible=()=>current()&&displayConfirmed&&!namedPending&&!!namedReviewed&&
    namedReviewed.sequence===displaySequence&&namedReviewed.label===selector.value&&namedApprove.checked;
  const syncNamedButtons=()=>{
    for(const b of [namedApply,namedRename,namedRemove])b.disabled=!namedEligible();
    namedRename.disabled=namedRename.disabled||renameInput.value!==namedApprovedRename;
  };
  const invalidateNamed=()=>{
    namedReviewed=null;namedTurn++;namedApprovedRename=null;namedApprove.checked=false;namedApprove.disabled=true;
    namedReport.replaceChildren();syncNamedButtons();
  };
  const namedAction=async(op)=>{
    if(!namedEligible()||(op==='rename'&&renameInput.value!==namedApprovedRename))return;
    const {label,text:expectedText}=namedReviewed;
    const request={op,label,expectedText,approved:true,...(op==='rename'?{newLabel:renameInput.value}: {})};
    namedPending=true;invalidateNamed();
    try{
      if(await save({appearanceLibraryChange:request})){
        refreshLibrary(op==='rename'?request.newLabel:op==='remove'?'':label);
        if(op==='apply')syncConfirmedDisplay();
        namedStatus.textContent=op==='apply'?'Named appearance applied. Other preferences were preserved.':
          op==='rename'?'Snapshot renamed. Active appearance unchanged.':'Snapshot removed. Active appearance unchanged.';
      }else if(current())namedStatus.textContent='Change not confirmed. Review the saved library again.';
    }finally{namedPending=false;syncNamedButtons();}
  };
  const namedApply=button('Apply named appearance',()=>namedAction('apply'));
  const namedRename=button('Rename reviewed appearance',()=>namedAction('rename'));
  const namedRemove=button('Remove reviewed appearance',()=>namedAction('remove'));
  const refreshLibrary=(chosen=selector.value)=>{
    selector.replaceChildren(node('option','Choose a named snapshot',{value:'',selected:!chosen}));
    const rows=view.prefs.appearanceLibrary??[];
    for(const record of rows)selector.append(node('option',record.label,{value:record.label,selected:record.label===chosen}));
    if(!rows.some(r=>r.label===chosen))selector.options[0].selected=true;
    invalidateNamed();
  };
  namedApprove.addEventListener('change',()=>{namedApprovedRename=namedApprove.checked?renameInput.value:null;syncNamedButtons();});
  selector.addEventListener('change',()=>{invalidateNamed();namedStatus.textContent='Review the selected snapshot.';});
  renameInput.addEventListener('input',()=>{namedApprove.checked=false;syncNamedButtons();});
  const namedSave=button('Save current appearance snapshot',async()=>{
    if(!current()||!displayConfirmed||namedPending||typeof view.appearance!=='string')return;
    namedPending=true;namedSave.disabled=true;
    const label=nameInput.value;
    try{
      if(await save({appearanceLibraryChange:{op:'save',label,expectedText:view.appearance,approved:true}})){
        refreshLibrary(label);nameInput.value='';namedStatus.textContent='Snapshot saved. Active appearance unchanged.';
      }else if(current())namedStatus.textContent='Save not confirmed. Review the saved library again.';
    }finally{namedPending=false;if(current())namedSave.disabled=false;}
  });
  const namedPreview=button('Review named appearance',async()=>{
    if(!current()||!displayConfirmed||namedPending)return;
    invalidateNamed();
    const record=(view.prefs.appearanceLibrary??[]).find(row=>row.label===selector.value);
    if(!record){namedStatus.textContent='Choose a named snapshot first.';return;}
    const turn=namedTurn,sequence=displaySequence;
    namedStatus.textContent='Checking saved appearance…';
    try{
      const parsed=await call('displayAppearancePreview',record.text);
      if(!current()||turn!==namedTurn||sequence!==displaySequence||selector.value!==record.label)return;
      const {profile,canonical}=parsed;
      if(canonical!==record.text)throw Error('The saved snapshot is no longer canonical.');
      const friendly=id=>GROUPS[0][2].find(x=>x[0]===id)?.[1]??id;
      const list=node('ul');
      for(const d of DISTRICTS)list.append(node('li',d.name+': '+(Object.hasOwn(profile.districtAesthetics,d.id)?friendly(profile.districtAesthetics[d.id]):'Inherits '+friendly(profile.aesthetic))));
      namedReport.replaceChildren(node('p',record.label+' · Global: '+friendly(profile.aesthetic)),list);
      namedReviewed={label:record.label,text:canonical,sequence};
      namedApprove.disabled=false;namedStatus.textContent='Review only. No preferences changed.';
    }catch(e){if(current()&&turn===namedTurn&&sequence===displaySequence)namedStatus.textContent=e.message;}
  });
  named.append(node('label','Snapshot label',{for:'appearance-library-name'}),nameInput,namedSave,
    node('label','Saved snapshots',{for:'appearance-library-select'}),selector,namedPreview,namedReport,
    node('label','New label for rename',{for:'appearance-library-rename'}),renameInput,namedLabel,
    row(namedApply,namedRename,namedRemove),namedStatus);
  refreshLibrary('');
  out.append(named);

  const sound = node('fieldset', null, { 'data-setting': 'sound' });
  sound.append(node('legend', 'Sound'));
  const check = (id, label, on, change) => {
    const input = node('input', null, { type: 'checkbox', id, checked: on });
    input.addEventListener('change', () => save(change(input.checked)));
    const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label));
    return l;
  };
  sound.append(check('display-sound-on', 'Play notification sounds', view.prefs.sound.on, (on) => ({ sound: { on } })));
  const volume = node('input', null, { type: 'range', id: 'display-sound-volume', min: '0', max: '100', step: '5', value: String(view.prefs.sound.volume) });
  volume.addEventListener('change', () => save({ sound: { volume: Number(volume.value) } }));
  const vl = node('label', null, { for: 'display-sound-volume' }); vl.append(document.createTextNode('Volume'), volume);
  sound.append(vl);
  for (const [cue, label] of CUE_LABELS) sound.append(check('display-sound-' + cue, label, view.prefs.sound[cue], (on) => ({ sound: { [cue]: on } })));
  sound.append(row(button('Play a test sound', () => {
    if (!(view.prefs.sound.volume > 0)) say('The volume is at 0.');
    else if (!playCue('done', { force: true })) say('This computer has no sound output the app can use.');
  })),
    text('Short tones made by the app itself. Dream Radio has its own volume and play button.', true));
  out.append(sound, radioPanel({ node, button, row, text, localRadio, isCurrent:current, trimCurrent:powerProfileCurrent }));
  if(speechCurrent&&speechCall&&localRadio)out.append(localSpeechPanel({node,button,row,text,radio:localRadio,speechCurrent,speechCall}));

  const gpu = node('fieldset', null, { 'data-setting': 'gpu' });
  gpu.append(node('legend', 'Graphics card'));
  gpu.append(check('display-gpu-off', 'Draw without the graphics card', view.prefs.gpu === 'off', (off) => ({ gpu: off ? 'off' : 'on' })));
  const gpuNote = text(gpuText(), true);
  gpu.append(gpuNote);
  out.append(gpu);
  function syncConfirmedDisplay(){
    for(const [field,,options] of GROUPS)
      for(const [value] of options)out.querySelector('#display-'+field+'-'+value).checked=savedField(field)===value;
    finderKeyHelp.textContent=finderShortcutLabel(view.prefs.finderShortcut);
    for(const key of ['on',...CUE_LABELS.map(x=>x[0])])
      out.querySelector('#display-sound-'+key).checked=view.prefs.sound[key];
    volume.value=String(view.prefs.sound.volume);
    out.querySelector('#display-gpu-off').checked=view.prefs.gpu==='off';
    gpuNote.textContent=gpuText();sync();refreshLibrary();powerDesk?.syncFromSaved();appearanceDesk?.syncFromSaved();
  }

  const cinematic = node('fieldset', null, { 'data-setting': 'cinematics' });
  cinematic.append(node('legend', 'Arrival and orientation'));
  const journeyInputs = {};
  const journeyNotice = text('Loading arrival preferences…', true);
  journeyNotice.setAttribute('role', 'status');
  const drawJourney = () => {
    for (const field of CINEMATIC_FLAGS) {
      journeyInputs[field].checked = surface.journey?.[field] === true;
      journeyInputs[field].disabled = surface.saving || surface.loading > 0 || !surface.journey;
    }
    replay.disabled = surface.saving || surface.loading > 0 || !surface.journey;
    if (resume) resume.disabled = replay.disabled;
    journeyNotice.textContent = surface.saving ? 'Saving arrival preferences…'
      : surface.loading ? 'Loading arrival preferences…' : surface.notice;
  };
  const saveJourney = async (change, reset = false) => {
    if (!current() || surface.saving || surface.loading || !surface.journey) { drawJourney(); return; }
    surface.saving = true;
    refreshCinematicViews(surface);
    try {
      surface.journey = await queueCinematic(call, async () => checkedJourney(await call('cinematicSet', change)));
      surface.notice = reset
        ? (surface.journey.opening ? 'Arrival reset. Restart LIMINAL OS to play it again.' : 'Arrival reset. Enable first-launch arrival and restart to play it again.')
        : 'Arrival preferences saved.';
    } catch {
      // A rejected or invalid response does not prove whether a save reached disk.
      // Read back the canonical state; if unavailable, stop presenting usable switches.
      try { surface.journey = await queueCinematic(call, async () => checkedJourney(await call('cinematicGet'))); }
      catch { surface.journey = null; }
      surface.notice = surface.journey
        ? 'Arrival preferences could not be confirmed. Showing the saved choices.'
        : 'Arrival preferences could not be confirmed. Reopen Comfort and display to try again.';
    } finally {
      surface.saving = false;
      refreshCinematicViews(surface);
    }
  };
  const journeyCheck = (id, label, field) => {
    const input = journeyInputs[field] = node('input', null, { type: 'checkbox', id, checked: surface.journey?.[field] === true });
    input.addEventListener('change', () => saveJourney({ [field]: input.checked }));
    const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label)); return l;
  };
  cinematic.append(journeyCheck('cinematic-opening', 'Play the full arrival on first launch', 'opening'),
    journeyCheck('cinematic-closing', 'Play the departure when supported', 'closing'),
    journeyCheck('cinematic-tutorial', 'Offer Employee Orientation', 'tutorial'),
    journeyCheck('cinematic-reduced', 'Use the shortened, low-motion arrival', 'shortened'));
  const replay = button('Replay arrival', () => saveJourney({ openingSeen: false }, true));
  const resume = resumeOrientation ? button('Resume Employee Orientation', async () => {
    if (!current() || surface.saving || surface.loading || !surface.journey) return;
    try { await resumeOrientation(); }
    catch { journeyNotice.textContent = 'Employee Orientation could not be opened. Try again.'; }
  }) : null;
  cinematic.append(row(replay));
  if (resume) cinematic.append(row(resume));
  cinematic.append(journeyNotice);
  surface.latest = out;
  surface.views.set(out, drawJourney);
  refreshCinematicViews(surface);
  cinematic.append(text('Cinematic presentation is fictional atmosphere. Operational status lines are read from the local application and remain clearly labelled.', true));
  out.append(cinematic);

  out.append(discord());

  const keys = node('dl', null, { class: 'keys' });
  const finderKeyHelp=node('dt',finderShortcutLabel(view.prefs.finderShortcut));
  keys.append(finderKeyHelp,node('dd',SHORTCUTS[0][1]+' The Find button is always available.'));
  for (const [k, what] of SHORTCUTS.slice(1)) keys.append(node('dt', k), node('dd', what));
  out.append(node('h3', 'Keyboard', { id: 'keyboard-help', tabindex: '-1' }), keys);
  return out;

  // What Discord would show comes from the main process, word for word what it sends, and stands above the switches.
  function discord() {
    const set = node('fieldset', null, { 'data-setting': 'discord' });
    set.append(node('legend', 'Discord status'));
    const preview = (id, title, lines) => {
      const box = node('div', null, { id, class: 'discord-preview' });
      box.append(node('strong', title), ...lines.map((line) => node('div', line)));
      return box;
    };
    set.append(text('Off unless you turn it on. When it is on, the Discord app on this computer shows this on your profile while LIMINAL OS is open:', true),
      preview('discord-preview-plain', 'With the first switch on', presence.preview.plain),
      preview('discord-preview-world', 'With both switches on, in the built-in world', presence.preview.world),
      text('Who can see it is up to Discord: your friends and people in servers you share, as set in Discord under User Settings, Activity Sharing. Discord also gets this app’s ID and process number, and may keep a recent activity.', true),
      text('Never shared: a world you named, projects, folders, prompts, agents, tasks, notes, model providers or keys.', true));
    const note = text('', true); note.id = 'discord-state'; note.setAttribute('role', 'status');
    const inputs = {};
    const draw = () => {
      for (const field of ['on', 'world']) {
        inputs[field].checked = presence.prefs[field];
        inputs[field].disabled = !presence.available || (field === 'world' && !presence.prefs.on);
      }
      note.textContent = discordText(presence);
    };
    for (const [field, label] of [['on', 'Show in Discord that LIMINAL OS is open'], ['world', 'Also show the built-in world’s name']]) {
      const input = inputs[field] = node('input', null, { type: 'checkbox', id: 'discord-' + field });
      input.addEventListener('change', async () => {
        try { presence = await call('presenceSet', { [field]: input.checked }); }
        catch (e) { say(e.message); }
        draw();
      });
      const l = node('label', null, { for: 'discord-' + field }); l.append(input, document.createTextNode(label));
      set.append(l);
    }
    set.append(note);
    draw();
    return set;
  }

  function discordText({ available, state, code }) {
    if (!available) return 'This build has no Discord application ID yet, so nothing can be shown and the switches are off.';
    return {
      off: 'Off. Nothing is sent to Discord.',
      connecting: 'Asking Discord…',
      shown: 'Discord took the status and can show it now.',
      waiting: 'Discord was not found on this computer. The app looks again every half minute.',
      refused: `Discord did not take the status${code ? ` (code ${code})` : ''}. Turn the switch off and on to try again.`,
    }[state];
  }

  function gpuText() {
    const g = view.gpu;
    if (g.byEnv) return 'Drawing without the graphics card now, because the app was started with LIMINAL_GPU=off.';
    const now = g.drawing ? 'Drawing with the graphics card now.' : 'Drawing without the graphics card now.';
    return g.restart ? now + ' Your change takes effect the next time the app starts.' : now + ' Use this if the window is blank or garbled, as on some Raspberry Pi setups.';
  }
}
