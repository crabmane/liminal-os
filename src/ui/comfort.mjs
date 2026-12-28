// Comfort and display choices applied to the page, and the colony's sound cues.
// The cues are made here from plain tones (Web Audio oscillators): no sound files, nothing fetched.

import {applyFinderShortcut} from './finder-shortcut.mjs';

let prefs = { motion: 'system', effects: 'full', lighting: 'local', scale: 100, sound: { on: false, volume: 50, approval: true, done: true, failed: true } };

let solarPhase = null, weather = null;
export const currentSky = () => weather;
export function applySky(light, sky) {
  solarPhase = light;
  weather = sky;
  updateLighting();
}

// These are artistic lighting phases, not a sunrise/sunset forecast.
export function lightAt(now) {
  const hour = now.getHours();
  return hour < 6 || hour >= 20 ? 'night' : hour < 7 ? 'dawn' : hour < 18 ? 'day' : 'dusk';
}

export function updateLighting(now = new Date()) {
  const d = globalThis.document?.documentElement?.dataset;
  const phase = prefs.lighting === 'local' ? (solarPhase ?? lightAt(now)) : prefs.lighting;
  if (d && d.lighting !== phase) d.lighting = phase;
}

let districtContext=null;
const PRESETS=['classic','rain-archive','midnight-ballroom','bossa-nova-lounge','frutiger-aero','corporate-dystopia','minimalist-productivity'];
export function applyDistrictAesthetic(id=null){
  districtContext=id;
  const options=prefs.districtAesthetics;
  const candidate=id&&options&&Object.hasOwn(options,id)?options[id]:prefs.aesthetic;
  const d=globalThis.document?.documentElement?.dataset;
  if(d)d.aesthetic=PRESETS.includes(candidate)?candidate:'classic';
}
export const currentAestheticDistrict=()=>districtContext;
export function applyDisplay(next) {
  if (next && typeof next === 'object') prefs = next;
  const d = globalThis.document?.documentElement?.dataset;
  if (d) { d.motion = prefs.motion; d.effects = prefs.effects; }
  applyDistrictAesthetic(districtContext);
  applyFinderShortcut(globalThis.document?.getElementById?.('finder-open'),prefs.finderShortcut);
  updateLighting();
  return prefs;
}
export const currentDisplay = () => prefs;

// Each cue is a few short notes: [frequency in Hz, start s, length s].
const CUES = {
  approval: { wave: 'triangle', notes: [[659.3, 0, 0.12], [880, 0.14, 0.18]] },          // up: something needs you
  done: { wave: 'sine', notes: [[523.3, 0, 0.1], [659.3, 0.1, 0.1], [784, 0.2, 0.22]] }, // a small rising chord
  failed: { wave: 'square', notes: [[440, 0, 0.14], [329.6, 0.16, 0.24]] },              // down: look at it
};
export const CUE_NAMES = Object.freeze(Object.keys(CUES));
const GAP_MS = 1200;
let audio = null, lastAt = -Infinity;

// Plays a cue if sound is on and that cue is wanted. `force` is the panel's test button.
// Returns whether a sound was started, so callers and tests can tell.
export function playCue(name, { force = false, now = Date.now() } = {}) {
  const s = prefs.sound || {};
  const cue = CUES[name];
  if (!cue || (!force && (!s.on || s[name] === false)) || !(s.volume > 0)) return false;
  if (!force && now - lastAt < GAP_MS) return false; // a burst of events makes one sound
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return false;
  try {
    audio = audio || new Ctx();
    if (audio.state === 'suspended') audio.resume?.();
    const t0 = audio.currentTime + 0.02, peak = 0.18 * (s.volume / 100);
    for (const [freq, at, len] of cue.notes) {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = cue.wave; osc.frequency.value = freq;
      const top = cue.wave === 'square' ? peak * 0.45 : peak;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(top, t0 + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      osc.connect(gain).connect(audio.destination);
      osc.start(t0 + at); osc.stop(t0 + at + len + 0.02);
    }
    lastAt = now;
    return true;
  } catch { return false; }
}

// Which cue a harness event calls for, if any.
export function cueFor(event) {
  if (!event || typeof event !== 'object') return null;
  if (event.type === 'approval.requested') return 'approval';
  if (event.type === 'task.state' && event.data?.status === 'done') return 'done';
  if (event.type === 'task.state' && event.data?.status === 'failed') return 'failed';
  return null;
}
