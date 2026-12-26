// Comfort and display: motion, effects, light, size, sound cues and the graphics card, for this
// computer and every world on it. Each choice is saved in the main process as it changes and applied
// at once; the panel is not redrawn, so focus stays on the control the user just used.
import { applyDisplay, currentAestheticDistrict, playCue } from './comfort.mjs';

import { DISTRICTS } from './colony-map.mjs';

export const SHORTCUTS = Object.freeze([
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
  ['scale', 'Size', [[100, '100%'], [125, '125%'], [150, '150%']]],
];
const CUE_LABELS = [['approval', 'When an agent waits for your approval'], ['done', 'When a task finishes'], ['failed', 'When a task fails']];

// Sequence display mutations across settings panel remounts. The app profile is
// device-wide; stale asynchronous snapshots must not repaint a newer choice.
let displaySequence=0, openingSequence=0;
export async function settingsPanel({ call, say, node, button, row, text, isCurrent=()=>true }) {
  const out = node('div', null, { class: 'settings' });
  const openedAt=displaySequence, opening=++openingSequence;
  let [view, presence] = await Promise.all([call('displayGet'), call('presenceGet')]);
  if(isCurrent()&&openedAt===displaySequence&&opening===openingSequence)applyDisplay(view.prefs);
  const current=()=>isCurrent()&&out.isConnected&&out.parentElement?.inert!==true;
  out.append(text('These choices are for this computer and every world on it. Each one is saved as you change it.', true));
  let displayConfirmed=true;
  const displayStatus=node('p',null,{'role':'status','id':'display-save-status'});
  out.append(displayStatus);
  const save = async (change) => {
    // No detached or superseded panel control is allowed to initiate a write.
    if(!current())return false;
    const sequence=++displaySequence;
    displayStatus.textContent='Saving display preference…';
    try {
      const next=await call('displaySet',change);
      if(sequence!==displaySequence)return false;
      applyDisplay(next.prefs);
      if(!current())return false;
      view=next;
      if(!displayConfirmed){displayConfirmed=true;syncConfirmedDisplay();}
      gpuNote.textContent=gpuText();displayStatus.textContent='';return true;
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

  for (const [field, legend, options] of GROUPS) {
    const set = node('fieldset', null, { 'data-setting': field });
    set.append(node('legend', legend));
    for (const [value, label] of options) {
      const id = `display-${field}-${value}`;
      const input = node('input', null, { type: 'radio', name: 'display-' + field, id, value: String(value), checked: view.prefs[field] === value });
      input.addEventListener('change', () => { if (input.checked) save({ [field]: value }); });
      const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label));
      set.append(l);
    }
    out.append(set);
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

  const sound = node('fieldset', null, { 'data-setting': 'sound' });
  sound.append(node('legend', 'Sound'));
  const check = (id, label, on, change) => {
    const input = node('input', null, { type: 'checkbox', id, checked: on });
    input.addEventListener('change', () => save(change(input.checked)));
    const l = node('label', null, { for: id }); l.append(input, document.createTextNode(label));
    return l;
  };
  sound.append(check('display-sound-on', 'Play sounds', view.prefs.sound.on, (on) => ({ sound: { on } })));
  const volume = node('input', null, { type: 'range', id: 'display-sound-volume', min: '0', max: '100', step: '5', value: String(view.prefs.sound.volume) });
  volume.addEventListener('change', () => save({ sound: { volume: Number(volume.value) } }));
  const vl = node('label', null, { for: 'display-sound-volume' }); vl.append(document.createTextNode('Volume'), volume);
  sound.append(vl);
  for (const [cue, label] of CUE_LABELS) sound.append(check('display-sound-' + cue, label, view.prefs.sound[cue], (on) => ({ sound: { [cue]: on } })));
  sound.append(row(button('Play a test sound', () => {
    if (!(view.prefs.sound.volume > 0)) say('The volume is at 0.');
    else if (!playCue('done', { force: true })) say('This computer has no sound output the app can use.');
  })),
    text('Short tones made by the app itself. Nothing plays unless sound is on.', true));
  out.append(sound);

  const gpu = node('fieldset', null, { 'data-setting': 'gpu' });
  gpu.append(node('legend', 'Graphics card'));
  gpu.append(check('display-gpu-off', 'Draw without the graphics card', view.prefs.gpu === 'off', (off) => ({ gpu: off ? 'off' : 'on' })));
  const gpuNote = text(gpuText(), true);
  gpu.append(gpuNote);
  out.append(gpu);
  function syncConfirmedDisplay(){
    for(const [field,,options] of GROUPS)
      for(const [value] of options)out.querySelector('#display-'+field+'-'+value).checked=view.prefs[field]===value;
    for(const key of ['on',...CUE_LABELS.map(x=>x[0])])
      out.querySelector('#display-sound-'+key).checked=view.prefs.sound[key];
    volume.value=String(view.prefs.sound.volume);
    out.querySelector('#display-gpu-off').checked=view.prefs.gpu==='off';
    gpuNote.textContent=gpuText();sync();
  }

  out.append(discord());

  const keys = node('dl', null, { class: 'keys' });
  for (const [k, what] of SHORTCUTS) keys.append(node('dt', k), node('dd', what));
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
