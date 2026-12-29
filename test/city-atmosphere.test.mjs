// The air of the Infinite City (M9): the hour, the season, the weather, rain and snow, ambient sound
// and the optional strange hours. All of it is worked out on this computer; the tests check that it
// is steady, that it asks nobody for anything, and that fiction writes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { cityView, labelClear } from '../src/ui/city/view.mjs';
import { buildBlock, envAt, PRESETS } from '../src/ui/city/scene.mjs';
import { MESH, STRIDE } from '../src/ui/city/gl.mjs';
import { createAmbience, levels, LAYERS } from '../src/ui/city/ambience.mjs';

const SEED = city.DEFAULT_SEED;
const at = (month, day = 15, hour = 12, minute = 0) => new Date(2026, month, day, hour, minute);

test('the hour follows this computer\'s clock or stays where the owner fixed it; the season follows the calendar or a choice', () => {
  assert.equal(city.hoursOf('local', at(5, 15, 14, 30)), 14.5);
  assert.deepEqual(['dawn', 'noon', 'dusk', 'night'].map((c) => city.hoursOf(c, at(5, 15, 3))), [6.2, 12, 18.6, 23]);
  assert.deepEqual([0, 3, 6, 9].map((m) => city.seasonOf('auto', at(m))), ['winter', 'spring', 'summer', 'autumn']);
  assert.deepEqual([0, 3, 6, 9].map((m) => city.seasonOf('auto-south', at(m))), ['summer', 'autumn', 'winter', 'spring']);
  for (const s of city.SEASONS) assert.equal(city.seasonOf(s, at(0)), s);
  assert.deepEqual(Object.keys(city.SEASON_LOOK), city.SEASONS);
  // Leaves are greener in spring and turn in autumn; the street view draws that.
  const park = city.blockOf(SEED, 3, -4, null), leaf = (season) => { const cones = buildBlock(park, { preset: PRESETS.ps2, lod: 0, season })[MESH.cone]; return [cones[6], cones[7], cones[8]]; };
  assert.ok(leaf('autumn')[0] > leaf('summer')[0] * 2 && leaf('autumn')[2] < leaf('summer')[2], 'autumn leaves are red-brown');
  assert.ok(leaf('spring')[1] > leaf('summer')[1]);
  assert.deepEqual(buildBlock(park, { preset: PRESETS.ps2, lod: 0 })[MESH.cone], buildBlock(park, { preset: PRESETS.ps2, lod: 0, season: 'summer' })[MESH.cone]);
});

test('weather is made from the seed and the calendar, the same for a three-hour slot, and snows only in winter', () => {
  const seen = { spring: {}, summer: {}, autumn: {}, winter: {} };
  for (let day = 0; day < 365; day++) for (let slot = 0; slot < 8; slot++) {
    // A local clock can skip 02:40 in spring. Constructing that time
    // normalizes it into the next slot. Compare every real hour instead.
    const season = city.seasonOf('auto', new Date(2026, 0, 1 + day, 12));
    let w;
    for (let hour = slot * 3; hour < slot * 3 + 3; hour++) for (const minute of [0, 59]) {
      const date = new Date(2026, 0, 1 + day, hour, minute);
      if (date.getHours() !== hour || date.getMinutes() !== minute) continue;
      const reading = city.generatedWeather(SEED, date, season);
      if (w) assert.deepEqual(reading, w, 'steady inside a slot at ' + date.toString());
      else w = reading;
    }
    assert.ok(w, 'every three-hour slot has at least one real reading');
    assert.ok(w.strength >= 0.3 && w.strength < 0.9 && w.wind >= -20 && w.wind <= 20);
    seen[season][w.kind] = (seen[season][w.kind] ?? 0) + 1;
  }
  for (const season of ['spring', 'summer', 'autumn']) assert.equal(seen[season].snow, undefined, season + ' has no snow');
  assert.ok(seen.winter.snow > 40 && seen.summer.clear > seen.winter.clear && seen.autumn.rain > seen.summer.rain, JSON.stringify(seen));
  assert.notDeepEqual([...Array(40)].map((_, d) => city.generatedWeather('another-seed', new Date(2026, 3, 1 + d, 10), 'spring').kind), [...Array(40)].map((_, d) => city.generatedWeather(SEED, new Date(2026, 3, 1 + d, 10), 'spring').kind));
});

test('the sky says where it comes from: chosen, live only when the app already holds a reading, else generated', () => {
  const date = at(9, 10, 10), season = 'autumn', made = city.skyOf({ seed: SEED, date, season });
  assert.equal(made.source, 'generated'); assert.match(made.words, / · autumn · generated weather, not a forecast$/);
  assert.equal(made.kind, city.generatedWeather(SEED, date, season).kind);
  const rain = city.skyOf({ seed: SEED, date, season, choice: 'rain' });
  assert.deepEqual([rain.kind, rain.fall, rain.source], ['rain', 'rain', 'chosen']); assert.equal(rain.words, 'Rain · autumn · chosen in City controls');
  assert.equal(city.skyOf({ seed: SEED, date, season, choice: 'clear', live: { fall: 'rain', mist: 0.1, strength: 0.5, clouds: 90, drift: 30 } }).kind, 'clear', 'the owner\'s choice wins over a live reading');
  const live = city.skyOf({ seed: SEED, date, season, live: { label: 'Snow', fall: 'snow', mist: 0.08, strength: 0.3, clouds: 95, drift: -40 } });
  assert.deepEqual([live.kind, live.fall, live.source], ['snow', 'snow', 'live']); assert.match(live.words, /^(Light snow|Snow) · autumn · live weather$/);
  assert.equal(city.skyOf({ seed: SEED, date, season, live: { fall: 'dry', mist: 0.26, strength: 0.2, clouds: 100, drift: 0 } }).kind, 'fog');
  assert.equal(city.skyOf({ seed: SEED, date, season, live: { fall: 'dry', mist: 0.02, strength: 0.2, clouds: 20, drift: 0 } }).kind, 'clear');
  assert.equal(city.skyOf({ seed: SEED, date, season, choice: 'hail' }).source, 'generated', 'an unknown choice is no choice');
  // What the sky does to the hour's light.
  const noon = envAt(12), clear = city.weathered(noon, city.skyOf({ seed: SEED, date, season, choice: 'clear' }));
  assert.equal(clear, noon);
  const wet = city.weathered(noon, rain), fog = city.weathered(noon, city.skyOf({ seed: SEED, date, season, choice: 'fog' })), snow = city.weathered(noon, city.skyOf({ seed: SEED, date, season, choice: 'snow' }));
  assert.ok(wet.wet > 0.5 && wet.sunColor[0] < noon.sunColor[0] && wet.fogDensity > noon.fogDensity, 'rain wets the streets and dims the sun');
  assert.ok(fog.fogDensity > noon.fogDensity * 4 && fog.wet === 0, 'fog thickens the air and wets nothing');
  assert.ok(snow.ambient[0] > wet.ambient[0] && snow.wet > 0 && snow.wet < wet.wet);
  assert.equal(noon.wet, 0, 'the hour\'s own light is not changed');
});

test('rain and snow fall around the camera: steady for a moment in time, falling as time passes, absent from a dry sky', () => {
  const date = at(9, 10, 10), rain = city.skyOf({ seed: SEED, date, season: 'autumn', choice: 'rain' }), snow = city.skyOf({ seed: SEED, date, season: 'winter', choice: 'snow' });
  assert.deepEqual(city.precipitation(city.skyOf({ seed: SEED, date, season: 'autumn', choice: 'fog' }), 0, 2, 0, 5, 300), []);
  assert.deepEqual(city.precipitation(null, 0, 2, 0, 5, 300), []);
  assert.deepEqual(city.precipitation(rain, 0, 2, 0, 5, 0), []);
  const now = city.precipitation(rain, 100, 2, -40, 5, 300), later = city.precipitation(rain, 100, 2, -40, 5.05, 300);
  assert.deepEqual(city.precipitation(rain, 100, 2, -40, 5, 300), now);
  assert.ok(now.length > 150 && now.length <= 300);
  for (const [x, y, z, len] of now) assert.ok(Math.abs(x - 100) <= 13.01 && Math.abs(z + 40) <= 13.01 && y > 2 - 8 && y < 2 + 10 && len >= 0.5 && len <= 0.9, `${x}, ${y}, ${z}`);
  const fell = now.filter(([, y], i) => later[i][1] < y).length;
  assert.ok(fell > now.length * 0.9, `${fell} of ${now.length} drops are lower a moment later`);
  // Snow is slower and its flakes are small; a step of the walker does not drag the rain along.
  const flakes = city.precipitation(snow, 100, 2, -40, 5, 300), flakesLater = city.precipitation(snow, 100, 2, -40, 5.05, 300);
  assert.ok(flakes.every((f) => f[3] === 0.06));
  assert.ok(Math.abs(flakes[0][1] - flakesLater[0][1]) < Math.abs(now[0][1] - later[0][1]));
  const stepped = city.precipitation(rain, 100.4, 2, -40, 5, 300);
  assert.ok(stepped.filter((d, i) => d[0] === now[i][0] && d[2] === now[i][2]).length > now.length * 0.9);
});

test('strange hours belong to the Forgotten District at night and to nothing else, and every one is marked as fiction', () => {
  let figures = 0, flickers = 0, blocks = 0;
  for (let cz = -6; cz <= 5; cz++) for (let cx = -6; cx <= 9; cx++) {
    const block = city.blockOf(SEED, cx, cz, null);
    for (let day = 0; day < 30; day++) {
      assert.equal(city.strangeAt(SEED, block, 13, day), null, 'nothing strange by day');
      const e = city.strangeAt(SEED, block, 23.5, day);
      if (block.zone !== 'forgotten') { assert.equal(e, null, `${block.zone} block ${cx}, ${cz}`); continue; }
      blocks++;
      assert.deepEqual(e, city.strangeAt(SEED, block, 2, day), 'the same all night');
      if (!e) continue;
      assert.equal(e.fiction, true);
      if (e.kind === 'figure') { figures++; assert.ok(Math.floor(e.x / 64) === cx && Math.floor(e.z / 64) === cz && e.gone > 10); }
      else { flickers++; assert.equal(e.kind, 'flicker'); assert.ok(block.buildings.some((b) => b.id === e.building)); }
    }
  }
  assert.ok(blocks > 200 && figures > 20 && flickers > 20, JSON.stringify({ blocks, figures, flickers }));
  assert.match(city.STRANGE_NOTE, /fiction/);
});

test('the city\'s view choices keep the new ones, fall back on a bad value, and leave strange hours off until asked', () => {
  const d = city.normalizePrefs();
  assert.deepEqual([d.clock, d.weather, d.season, d.ambience, d.strange], ['local', 'auto', 'auto', true, false]);
  const set = city.normalizePrefs({ clock: 'night', weather: 'snow', season: 'auto-south', ambience: false, strange: true });
  assert.deepEqual([set.clock, set.weather, set.season, set.ambience, set.strange], ['night', 'snow', 'auto-south', false, true]);
  const bad = city.normalizePrefs({ clock: 'teatime', weather: 7, season: null, ambience: 'yes', strange: 1 }, set);
  assert.deepEqual([bad.clock, bad.weather, bad.season, bad.ambience, bad.strange], ['night', 'snow', 'auto-south', false, true]);
  // A file saved before these choices existed reads as the defaults.
  assert.equal(city.normalizePrefs({ preset: 'ps1', fov: 80 }).weather, 'auto');
});

// A stand-in for the browser's audio: it records what was built and how loud each gain is.
function fakeAudio() {
  const made = [];
  class Ctx {
    constructor() { this.sampleRate = 8000; this.destination = {}; this.state = 'running'; made.push(this); this.gains = []; this.sources = 0; }
    createGain() { const g = { gain: { value: 1 }, connect() {} }; this.gains.push(g); return g; }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() { this.sources++; return { connect() {}, start() {} }; }
    createBiquadFilter() { return { frequency: { value: 0 }, connect() {} }; }
    createOscillator() { this.sources++; return { frequency: { value: 0 }, connect() {}, start() {} }; }
    suspend() { this.state = 'suspended'; } resume() { this.state = 'running'; }
  }
  return { Ctx, made };
}

test('ambient sound is made here, plays only when sound is on, and falls silent when the city closes', () => {
  const rain = { fall: 'rain', strength: 0.8, wind: 10 }, dry = { fall: 'dry', strength: 0.4, wind: 0 };
  assert.deepEqual(Object.keys(levels()), LAYERS);
  assert.equal(levels({ where: 'street', sky: dry }).rain, 0);
  assert.ok(levels({ where: 'street', sky: rain }).rain > levels({ where: 'room', sky: rain }).rain && levels({ where: 'room', sky: rain }).rain > 0, 'rain is muffled indoors');
  assert.equal(levels({ where: 'under', sky: rain }).rain, 0); assert.equal(levels({ where: 'platform', sky: rain }).wind, 0);
  assert.ok(levels({ where: 'roof', sky: rain }).wind > levels({ where: 'street', sky: rain }).wind);
  assert.ok(levels({ where: 'under' }).hum > levels({ where: 'street' }).hum);
  for (const where of ['street', 'roof', 'room', 'under', 'platform', 'passage']) for (const v of Object.values(levels({ where, sky: rain, night: 1 }))) assert.ok(v >= 0 && v <= 0.2);

  const { Ctx, made } = fakeAudio(), sound = createAmbience({ AudioContext: Ctx });
  assert.equal(sound.update({ on: false, volume: 60, where: 'street', sky: rain }), 'off');
  assert.equal(sound.update({ on: true, volume: 0, where: 'street', sky: rain }), 'off');
  assert.equal(made.length, 0, 'with sound off no audio context is ever made');
  assert.equal(sound.update({ on: true, volume: 60, where: 'street', sky: rain, night: 0 }), 'on');
  assert.equal(made.length, 1);
  const [master, air, wind, wet, hum] = made[0].gains;
  assert.equal(master.gain.value, 0.6);
  assert.deepEqual([air.gain.value, wind.gain.value, wet.gain.value, hum.gain.value], Object.values(levels({ where: 'street', sky: rain, night: 0 })));
  sound.update({ on: true, volume: 60, where: 'room', sky: rain });
  assert.ok(wet.gain.value < 0.05 && wet.gain.value > 0);
  assert.equal(made.length, 1, 'one context for the whole visit');
  sound.stop();
  assert.deepEqual([sound.state, master.gain.value, made[0].state], ['off', 0, 'suspended']);
  assert.equal(sound.update({ on: true, volume: 40, where: 'street', sky: dry }), 'on'); assert.equal(made[0].state, 'running');
  // A device with no audio says so and is never asked again to make a sound it cannot.
  const none = createAmbience({});
  assert.equal(none.update({ on: true, volume: 60 }), 'unavailable'); assert.equal(none.state, 'unavailable');
});

function open3d({ prefs = {}, sky = null, sound = { on: false, volume: 50 }, audio = null, saidAgo = undefined } = {}) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section></body></html>');
  if (audio) document.defaultView.AudioContext = audio;
  const said = [], calls = [], frames = [], drops = [];
  const state = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, found: [], canUndo: false, counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, index) => { if (index === 3) drops.push(n); }, draw: (frame) => { frames.push(frame); return true; } });
  let kept = city.normalizePrefs(prefs);
  const call = async (name, ...args) => { calls.push([name, ...args]); if (name === 'cityPrefsSet') kept = city.normalizePrefs({ ...kept, ...args[0] }); return name.startsWith('cityPrefs') ? kept : state; };
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), saidAgo, sky: () => sky, display: () => ({ sound }), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  let clock = 0;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) view.frame(clock += 100); };
  const key = (k) => { const e = new document.defaultView.Event('keydown', { bubbles: true, cancelable: true }); e.key = k; layer.querySelector('.city-canvas').dispatchEvent(e); };
  return { layer, view, said, calls, frames, drops, tick, key, data: () => layer.dataset, words: () => layer.querySelector('.city-sky').textContent, place: () => layer.querySelector('.city-place').textContent };
}

test('the window lights the city for the chosen hour, season and weather, draws what falls, and keeps the rain out of rooms', async () => {
  const ui = open3d({ prefs: { clock: 'noon', weather: 'rain', season: 'autumn' } });
  await ui.view.open(); ui.tick(3);
  assert.deepEqual([ui.data().weather, ui.data().season, ui.data().sky, ui.data().night], ['rain', 'autumn', 'chosen', '0.00']);
  assert.equal(ui.words(), 'Rain · autumn · chosen in City controls');
  assert.ok(Number(ui.data().drops) > 100 && ui.drops.at(-1) === Number(ui.data().drops), `${ui.data().drops} drops drawn on their own layer`);
  assert.ok(ui.frames.at(-1).env.wet > 0.5, 'wet streets');
  // Indoors nothing falls and the light is the room's own.
  ui.view.enter(city.buildingById(SEED, null, 'central.admin-tower')); ui.tick(2);
  assert.equal(ui.data().drops, '0'); assert.equal(ui.frames.at(-1).env.wet ?? 0, 0);
  ui.view.leave(); ui.tick(2);
  assert.ok(Number(ui.data().drops) > 100);
  // Night, snow, winter; then the lightest preset, which draws no drops at all.
  await ui.view.setPrefs({ clock: 'night', weather: 'snow', season: 'winter' }); ui.tick(2);
  assert.deepEqual([ui.data().weather, ui.data().season], ['snow', 'winter']); assert.ok(Number(ui.data().night) > 0.9);
  assert.equal(ui.words(), 'Snow · winter · chosen in City controls');
  await ui.view.setPrefs({ preset: 'lite' }); ui.tick(2);
  assert.equal(ui.data().drops, '0');
  // Automatic weather with no live reading is generated; with one the app already holds, it is used and named.
  await ui.view.setPrefs({ preset: 'ps2', weather: 'auto' }); ui.tick(2);
  assert.equal(ui.data().sky, 'generated'); assert.match(ui.words(), /generated weather, not a forecast$/);
  const live = open3d({ prefs: { clock: 'noon' }, sky: { label: 'Rain', fall: 'rain', mist: 0.1, strength: 0.5, clouds: 90, drift: 20 } });
  await live.view.open(); live.tick(3);
  assert.deepEqual([live.data().weather, live.data().sky], ['rain', 'live']); assert.match(live.words(), /live weather$/);
  // The city asked for the saved city, its view choices and recorded state, and for nothing about the weather or the place.
  for (const [name] of [...ui.calls, ...live.calls]) assert.ok(['cityPrefsGet', 'cityPrefsSet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
});

test('strange hours stay off until the owner switches them on, are marked as fiction, and write nothing', async () => {
  const forgotten = city.directory(SEED, null).find((b) => b.districtId === 'forgotten');
  const off = open3d({ prefs: { clock: 'night' } });
  await off.view.open(); off.view.goTo(forgotten); off.tick(3);
  assert.equal(off.data().strange, '0'); assert.doesNotMatch(off.place(), /fiction/);
  const on = open3d({ prefs: { clock: 'night', strange: true } });
  await on.view.open();
  // Somewhere in the Forgotten District tonight something is strange; walk the district's blocks until it shows.
  let found = false;
  for (const b of city.directory(SEED, null).filter((x) => x.districtId === 'forgotten')) { on.view.goTo(b); await on.view.setPrefs({ strange: true }); on.tick(3); if (Number(on.data().strange) > 0) { found = true; break; } }
  assert.equal(found, true, 'a strange thing near one of the district\'s buildings tonight');
  assert.match(on.place(), /^12 The Forgotten District · strange hours \(fiction\)$/);
  // By day the same place is only a place.
  await on.view.setPrefs({ clock: 'noon' }); on.tick(3);
  assert.equal(on.data().strange, '0'); assert.equal(on.place(), '12 The Forgotten District');
  // Outside the district nothing is strange at any hour.
  await on.view.setPrefs({ clock: 'night' }); on.view.goTo(city.buildingById(SEED, null, 'central.city-hall')); on.tick(3);
  assert.equal(on.data().strange, '0');
  for (const [name] of on.calls) assert.ok(['cityPrefsGet', 'cityPrefsSet', 'cityState', 'harnessState', 'serverRoom', 'modelFit'].includes(name), name + ' was called');
  assert.equal(on.calls.filter((c) => c[0] === 'cityPrefsSet').every((c) => Object.keys(c[1]).every((k) => ['strange', 'clock'].includes(k))), true, 'only the view choices were saved');
});

test('the window plays ambient sound only with sound on in Comfort and display and the city\'s own switch on', async () => {
  const quiet = fakeAudio(), silent = open3d({ audio: quiet.Ctx, sound: { on: false, volume: 70 } });
  await silent.view.open(); silent.tick(3);
  assert.equal(silent.data().ambience, 'off'); assert.equal(quiet.made.length, 0);
  const loud = fakeAudio(), heard = open3d({ audio: loud.Ctx, sound: { on: true, volume: 70 }, prefs: { weather: 'rain' } });
  await heard.view.open(); heard.tick(3);
  assert.equal(heard.data().ambience, 'on'); assert.equal(loud.made.length, 1); assert.equal(loud.made[0].gains[0].gain.value, 0.7);
  assert.ok(loud.made[0].gains[3].gain.value > 0, 'rain is heard on the street');
  await heard.view.setPrefs({ ambience: false }); heard.tick(3);
  assert.equal(heard.data().ambience, 'off'); assert.equal(loud.made[0].gains[0].gain.value, 0);
  await heard.view.setPrefs({ ambience: true }); heard.tick(3);
  assert.equal(heard.data().ambience, 'on');
  heard.view.close();
  assert.equal(heard.data().ambience, 'off'); assert.equal(loud.made[0].state, 'suspended');
});

test('a device that stays slow is told once about the lighter presets, and nothing is switched for the owner', async () => {
  // Frames 100 ms apart are 10 a second: under the mark for five seconds in a row.
  const slow = open3d();
  await slow.view.open(); slow.tick(45);
  assert.equal(slow.said.filter((m) => /frames a second/.test(m)).length, 0, 'not before five slow seconds have passed');
  slow.tick(30);
  const told = slow.said.filter((m) => /frames a second/.test(m));
  assert.equal(told.length, 1);
  assert.match(told[0], /10 frames a second.*Ultra-lightweight.*2D map/);
  slow.tick(100);
  assert.equal(slow.said.filter((m) => /frames a second/.test(m)).length, 1, 'told once, not every second');
  assert.equal(slow.data().preset, 'ps2', 'the preset is still the owner\'s choice');
  assert.equal(slow.calls.filter(([name]) => name === 'cityPrefsSet').length, 0, 'and nothing was saved');
  // The hint is nobody's answer, so it never replaces one: while the app's notice line changed in the
  // last four seconds (an action was just confirmed there) it waits, and comes in the first quiet second.
  // On a hosted Windows machine at 12 frames a second it used to land on top of "City theme: …".
  let ago = 500;
  const busy = open3d({ saidAgo: () => ago });
  await busy.view.open(); busy.tick(120);
  assert.equal(busy.said.filter((m) => /frames a second/.test(m)).length, 0, 'twelve slow seconds, and something was said half a second ago each time');
  ago = 3900; busy.tick(20);
  assert.equal(busy.said.filter((m) => /frames a second/.test(m)).length, 0, 'not quite four seconds');
  ago = 4000; busy.tick(12);
  assert.equal(busy.said.filter((m) => /frames a second/.test(m)).length, 1, 'quiet for four seconds: now');
  ago = 9000; busy.tick(60);
  assert.equal(busy.said.filter((m) => /frames a second/.test(m)).length, 1, 'and once');
  // The lightest 3D preset has nothing lighter to offer but the map, and is left alone.
  const lite = open3d({ prefs: { preset: 'lite' } });
  await lite.view.open(); lite.tick(120);
  assert.equal(lite.said.filter((m) => /frames a second/.test(m)).length, 0);
});

test('frames are timed against each other, whatever the process clock reads when the city opens', async () => {
  // The hint above once came sooner or later with how long the process had been running, because the
  // first second was counted from another clock. A process that has been up for hours must count the same.
  const real = globalThis.performance.now;
  for (const up of [0, 437, 9e6]) {
    globalThis.performance.now = () => up;
    try {
      const ui = open3d();
      await ui.view.open(); ui.tick(50);
      assert.equal(ui.said.filter((m) => /frames a second/.test(m)).length, 0, `process clock ${up}: not before five seconds of frames`);
      ui.tick(2);
      assert.equal(ui.said.filter((m) => /frames a second/.test(m)).length, 1, `process clock ${up}: told after five seconds of frames`);
    } finally { globalThis.performance.now = real; }
  }
});

test('a name label keeps out of the minimap corner and the button row', () => {
  const w = 1180, h = 700;
  assert.equal(labelClear(600, 300, w, h), true, 'the middle of the picture is free');
  assert.equal(labelClear(150, 270, w, h), false, 'over the minimap and the figures under it');
  assert.equal(labelClear(280, 100, w, h), false, 'a label centred just right of the corner would still reach into it');
  assert.equal(labelClear(150, 270, w, h, false), true, 'with the minimap switched off only the place name is kept clear');
  assert.equal(labelClear(150, 40, w, h, false), false);
  assert.equal(labelClear(600, h - 30, w, h), false, 'the buttons along the bottom');
  assert.equal(labelClear(600, 10, w, h), false, 'a label is written above its anchor, so the top edge would cut it');
});

