// City Hall's settings for the 3D view on this computer: graphics, camera, comfort and the key for
// every action. Each change is checked by the shared rules (src/core/city/controls.mjs), shown at
// once and saved in the profile through the allowlist.
import { ACTIONS_LIST, DEFAULT_KEYS, PRESET_IDS, MODE_IDS, keyOf, keyLabel, validKeys, RESERVED_KEYS, FOLK_NOTE } from '../../core/city/index.mjs';
import { PRESETS, AUTO, AUTO_LABEL } from './scene.mjs';
import { MODES } from './walk.mjs';
import { PAD_HELP } from './pad.mjs';

const PRESET_LABEL = (id) => (id === AUTO ? AUTO_LABEL + ' (best for this device)' : PRESETS[id]?.label ?? '2D map (lightest)');

export function citySettings({ node, button, row, text, box, say, city }, start) {
  let prefs = start;
  const out = node('div', null, { class: 'city-settings' });
  const set = async (change) => { prefs = await city.setPrefs(change); return prefs; };
  const pick = (label, id, options, value, onChange) => {
    const select = node('select', null, { id, 'aria-label': label });
    for (const [v, name] of options) { const o = node('option', name, { value: v }); if (v === value) o.setAttribute('selected', ''); select.append(o); }
    try { select.value = value; } catch { /* a document without live form controls keeps the attribute */ }
    select.addEventListener('change', () => onChange(select.value, select));
    return row(node('label', label + ' ', { for: id }), select);
  };
  const slide = (label, id, field, lo, hi) => {
    const range = node('input', null, { type: 'range', id, min: String(lo), max: String(hi), step: '1', value: String(prefs[field]) });
    const shown = node('output', String(prefs[field]), { for: id });
    range.addEventListener('input', () => { shown.textContent = range.value; });
    range.addEventListener('change', () => { void set({ [field]: Number(range.value) }); });
    return row(node('label', label + ' ', { for: id }), range, shown);
  };
  const flag = (label, id, field) => {
    const check = node('input', null, { type: 'checkbox', id });
    check.checked = !!prefs[field]; if (prefs[field]) check.setAttribute('checked', '');
    check.addEventListener('change', () => { void set({ [field]: !!check.checked }); });
    return row(check, node('label', ' ' + label, { for: id }));
  };
  out.append(box(node('h3', 'City view on this computer'),
    text('These choices are kept for this computer, not for a world. The 2D map needs no graphics card.', true),
    pick('Graphics', 'city-set-preset', PRESET_IDS.map((id) => [id, PRESET_LABEL(id)]), prefs.preset, async (v, select) => {
      // What is in use afterwards, which is not the pick when the app or the device refused it.
      prefs = { ...prefs, preset: (await city.setPreset(v)).preset };
      for (const o of select.querySelectorAll('option')) o.toggleAttribute('selected', o.getAttribute('value') === prefs.preset);
      try { select.value = prefs.preset; } catch { /* a document without live form controls keeps the attribute */ }
    }),
    pick('Camera', 'city-set-mode', MODE_IDS.map((id) => [id, MODES.find((m) => m[0] === id)[1]]), prefs.mode, (v) => city.setMode(v)),
    slide('Field of view', 'city-set-fov', 'fov', 50, 100),
    slide('Look speed', 'city-set-sensitivity', 'sensitivity', 1, 10),
    flag('Invert vertical look', 'city-set-invert', 'invertY'),
    flag('Sprint is a switch, not a hold', 'city-set-toggle-sprint', 'toggleSprint'),
    flag('Show the minimap', 'city-set-minimap', 'minimap'),
    flag('Show building names', 'city-set-labels', 'labels'),
    flag('Use a game controller when one is connected', 'city-set-gamepad', 'gamepad'),
    flag('Show passers-by (scenery, nobody real)', 'city-set-passers', 'passersBy'),
    flag('Passers-by and traffic react to you (they step aside, answer and brake; the lines are written, not AI)', 'city-set-reactions', 'reactions'),
    text(FOLK_NOTE, true),
    flag('Show traffic (scenery: moving cars and buses that carry nobody)', 'city-set-traffic', 'traffic'),
    pick('Street life (how many passers-by and vehicles; all scenery)', 'city-set-street-life', [['quiet', 'Quiet'], ['usual', 'Usual'], ['busy', 'Busy']], prefs.streetLife, (v) => set({ streetLife: v })),
    pick('Map overlay (a question the map answers in colour, from recorded state)', 'city-set-overlay', [['none', 'None'], ['projects', 'Projects with open tasks'], ['infrastructure', 'This computer, model use, the relay, plugins and checks'], ['usage', 'Tokens the listed tasks used']], prefs.overlay, (v) => set({ overlay: v })),
    pick('Time of day', 'city-set-clock', [['local', 'Follow this computer\'s clock'], ['dawn', 'Always dawn'], ['noon', 'Always noon'], ['dusk', 'Always dusk'], ['night', 'Always night']], prefs.clock, (v) => set({ clock: v })),
    pick('Weather', 'city-set-weather', [['auto', 'Automatic'], ['clear', 'Clear'], ['overcast', 'Overcast'], ['rain', 'Rain'], ['fog', 'Fog'], ['snow', 'Snow']], prefs.weather, (v) => set({ weather: v })),
    text('Automatic weather is made up from the city\'s seed and the calendar on this computer, and is not a forecast. It uses live weather only if you switched that on yourself in Comfort and display, and then only the reading the app already holds. The city asks nobody for the weather or for where you are.', true),
    pick('Season', 'city-set-season', [['auto', 'By the calendar (northern)'], ['auto-south', 'By the calendar (southern)'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']], prefs.season, (v) => set({ season: v })),
    flag('Ambient city sound, when sound is on in Comfort and display (made on this computer, no sound files)', 'city-set-ambience', 'ambience'),
    flag('Strange hours in the Forgotten District at night (fiction: scenery that changes nothing real)', 'city-set-strange', 'strange'),
    text(PAD_HELP, true),
    text('Reduced motion and low effects follow Comfort and display: the walker never glides between places, and water and lights hold still.', true)));

  const controls = box(node('h3', 'City controls'), text('Choose Change, then press the new key. Escape cancels. ' + RESERVED_KEYS.filter((k) => k.length > 1 || k === '?').join(', ') + ' keep their meaning in the whole app.', true));
  const list = node('ul', null, { class: 'city-keys' }), status = node('p', null, { class: 'muted', role: 'status', 'aria-live': 'polite', id: 'city-keys-status' });
  const draw = () => {
    list.replaceChildren();
    for (const [id, label] of ACTIONS_LIST) {
      const li = node('li'), keys = node('kbd', prefs.keys[id].map(keyLabel).join(' or '));
      li.dataset.action = id;
      const change = button('Change', () => {
        change.textContent = 'Press a key…'; status.textContent = 'Press the new key for “' + label + '”. Escape cancels.';
        const onKey = async (e) => {
          e.preventDefault(); e.stopPropagation();
          change.removeEventListener('keydown', onKey);
          if (e.key === 'Escape') { status.textContent = 'Unchanged.'; draw(); return; }
          const key = keyOf(e.key);
          if (!key) { status.textContent = 'That key cannot be used for a city action.'; draw(); return; }
          const next = { ...prefs.keys, [id]: [key] };
          try { validKeys(next); } catch (err) { status.textContent = err.message; draw(); return; }
          await set({ keys: next });
          status.textContent = '“' + label + '” is now ' + keyLabel(key) + '.';
          draw();
          list.querySelector(`li[data-action="${id}"] button`)?.focus?.();
        };
        change.addEventListener('keydown', onKey);
      });
      change.setAttribute('aria-label', 'Change the key for ' + label);
      li.append(node('span', label + ' '), keys, node('span', ' '), change);
      list.append(li);
    }
  };
  draw();
  controls.append(list, status, row(button('Reset city controls', async () => { await set({ keys: DEFAULT_KEYS }); status.textContent = 'City controls are back to their defaults.'; say('City controls reset.'); draw(); })));
  out.append(controls);
  return out;
}
