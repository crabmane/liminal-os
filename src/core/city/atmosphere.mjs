// The air of the city: the hour, the season, the weather, and the strange hours of the Forgotten
// District for an owner who switched them on. Everything here is worked out on this computer from
// the device clock, the seed and the owner's choices. Nothing is fetched: live weather is used only
// when the owner already enabled it in Comfort and display, and then only the reading the app holds.
import { hashText, mix } from './rng.mjs';
import { CHUNK } from './districts.mjs';

export const CLOCKS = Object.freeze(['local', 'dawn', 'noon', 'dusk', 'night']);
export const WEATHERS = Object.freeze(['auto', 'clear', 'overcast', 'rain', 'fog', 'snow']);
export const SEASON_CHOICES = Object.freeze(['auto', 'auto-south', 'spring', 'summer', 'autumn', 'winter']);
export const SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
const FIXED_HOUR = Object.freeze({ dawn: 6.2, noon: 12, dusk: 18.6, night: 23 });

// The hour the city is lit for: the device clock, or an hour the owner fixed.
export const hoursOf = (clock, date) => FIXED_HOUR[clock] ?? date.getHours() + date.getMinutes() / 60;
// The season: from the month of the device clock (northern or southern), or the owner's choice.
export function seasonOf(choice, date) {
  if (SEASONS.includes(choice)) return choice;
  const month = (date.getMonth() + (choice === 'auto-south' ? 6 : 0)) % 12;
  return month >= 2 && month <= 4 ? 'spring' : month >= 5 && month <= 7 ? 'summer' : month >= 8 && month <= 10 ? 'autumn' : 'winter';
}
// How leaves and lawns look in a season, as multipliers of their usual colour, and whether trees are bare.
export const SEASON_LOOK = Object.freeze({
  spring: Object.freeze({ leaf: [0.95, 1.25, 0.9], grass: [1, 1.15, 0.95] }), summer: Object.freeze({ leaf: [1, 1, 1], grass: [1, 1, 1] }),
  autumn: Object.freeze({ leaf: [2.9, 1.05, 0.5], grass: [1.25, 1, 0.75] }), winter: Object.freeze({ leaf: [1.05, 0.72, 0.95], grass: [0.95, 0.9, 1.05] }),
});

// ---- the weather ---------------------------------------------------------------------------------------
// Chances out of 100 of clear, overcast, rain, fog and snow in a three-hour slot of a season.
const ODDS = Object.freeze({ spring: [35, 30, 25, 10, 0], summer: [50, 28, 17, 5, 0], autumn: [25, 32, 28, 15, 0], winter: [25, 30, 10, 15, 20] });
const KINDS = Object.freeze(['clear', 'overcast', 'rain', 'fog', 'snow']);
// Weather made up for this city from its seed and the calendar: the same for a day's three-hour
// slot on every computer with the same seed, and not a forecast of anything.
export function generatedWeather(seed, date, season) {
  const day = date.getFullYear() * 372 + date.getMonth() * 31 + date.getDate(), slot = Math.floor(date.getHours() / 3);
  const h = mix(hashText(seed + ':weather'), day, slot), odds = ODDS[season] ?? ODDS.summer;
  let roll = h % 100, kind = 'clear';
  for (let i = 0; i < odds.length; i++) { if (roll < odds[i]) { kind = KINDS[i]; break; } roll -= odds[i]; }
  return { kind, strength: 0.3 + ((h >>> 8) % 60) / 100, wind: ((h >>> 16) % 41) - 20 };
}
const WORDS = Object.freeze({ clear: 'Clear', overcast: 'Overcast', rain: 'Rain', fog: 'Fog', snow: 'Snow' });
// The weather's tables, for an edition that works the same sky out in another language (city_gen.gd).
export const AIR = Object.freeze({ seasons: SEASONS, kinds: KINDS, odds: ODDS, words: WORDS });
// The sky over the city now. `choice` is the owner's weather setting; `live` is the reading the app
// holds when its optional live weather is on ({ fall, mist, strength, clouds, drift, label }), else
// null. Returns { kind, fall, strength, mist, clouds, wind, season, source, words }.
export function skyOf({ seed, date, choice = 'auto', season, live = null }) {
  let made, source;
  if (choice !== 'auto' && KINDS.includes(choice)) { made = { kind: choice, strength: 0.55, wind: 6 }; source = 'chosen'; }
  else if (live && typeof live === 'object') {
    const kind = live.fall === 'snow' ? 'snow' : live.fall === 'rain' ? 'rain' : live.mist >= 0.2 ? 'fog' : live.clouds >= 60 ? 'overcast' : 'clear';
    made = { kind, strength: Math.min(1, Math.max(0.2, Number(live.strength) || 0.3) * 1.4), wind: Math.max(-20, Math.min(20, (Number(live.drift) || 0) / 6)) }; source = 'live';
  } else { made = generatedWeather(seed, date, season); source = 'generated'; }
  const { kind, strength, wind } = made, fall = kind === 'rain' ? 'rain' : kind === 'snow' ? 'snow' : 'dry';
  const mist = kind === 'fog' ? 0.5 + strength * 0.5 : kind === 'rain' || kind === 'snow' ? 0.15 + strength * 0.2 : kind === 'overcast' ? 0.08 : 0;
  const clouds = kind === 'clear' ? 0 : kind === 'overcast' ? 0.7 : kind === 'fog' ? 0.6 : 0.85;
  const light = fall !== 'dry' && strength < 0.5 ? 'Light ' + WORDS[kind].toLowerCase() : WORDS[kind];
  const from = source === 'live' ? 'live weather' : source === 'chosen' ? 'chosen in City controls' : 'generated weather, not a forecast';
  return { kind, fall, strength, mist, clouds, wind, season, source, words: `${light} · ${season} · ${from}` };
}
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// The hour's light under a sky: clouds dim the sun, mist thickens the fog and greys the air, rain
// wets the streets. env is what the scene made for the hour; a new object is returned.
export function weathered(env, sky) {
  if (!sky || sky.kind === 'clear') return env;
  const grey = [0.5, 0.52, 0.55].map((v) => v * (0.25 + 0.75 * (1 - env.night))), snow = sky.fall === 'snow' ? 0.12 : 0;
  return { ...env, sunColor: env.sunColor.map((v) => v * (1 - 0.55 * sky.clouds)), ambient: env.ambient.map((v) => Math.min(1, v * (1 - 0.18 * sky.clouds) + snow * (1 - env.night))),
    fog: blend(env.fog, grey, Math.min(0.85, sky.clouds * 0.6 + sky.mist * 0.4)), zenith: blend(env.zenith, grey, Math.min(0.8, sky.clouds * 0.7)),
    fogDensity: env.fogDensity * (1 + sky.mist * 7), wet: sky.fall === 'rain' ? Math.min(1, 0.4 + sky.strength * 0.6) : sky.fall === 'snow' ? 0.15 : 0 };
}
// Rain or snow around a point: `count` drops in a box about the camera, each at a place that
// follows from its number and the time, so nothing is remembered between frames. Returns
// [x, y, z, length] per drop; a still picture (t fixed) under reduced motion.
export function precipitation(sky, cx, cy, cz, t, count) {
  if (!sky || sky.fall === 'dry' || count <= 0) return [];
  const out = [], snow = sky.fall === 'snow', span = 26, height = 16, speed = snow ? 1.6 : 13, n = Math.round(count * Math.min(1, 0.35 + sky.strength));
  for (let i = 0; i < n; i++) {
    const h = mix(0x51ed270b, i), px = (h % 2600) / 100, pz = ((h >>> 12) % 2600) / 100, phase = ((h >>> 22) % 100) / 100;
    const fallen = (phase * height + t * speed * (0.8 + (h % 7) / 20)) % height, sway = snow ? Math.sin(t * 0.9 + i) * 0.5 : 0;
    // Drops live in a box that moves with the camera in whole steps, so walking does not drag the rain along.
    const bx = Math.floor(cx / span) * span, bz = Math.floor(cz / span) * span;
    let x = bx + px + sky.wind * 0.02 * fallen + sway, z = bz + pz;
    x += Math.round((cx - x) / span) * span; z += Math.round((cz - z) / span) * span;
    out.push([x, cy + height * 0.6 - fallen, z, snow ? 0.06 : 0.5 + (h % 5) / 10]);
  }
  return out;
}

// ---- strange hours ---------------------------------------------------------------------------------------
// The Forgotten District at night, for an owner who switched "strange hours" on: scenery that is
// fiction and says so. A block gets at most one thing: a far figure that is not there when you
// come near, or windows that flicker in a tower nobody works in. Nothing here is an agent, a
// record or an event of the app, and nothing here is ever written anywhere.
export function strangeAt(seed, block, hours, day) {
  if (block.zone !== 'forgotten' || !(hours >= 20 || hours < 5)) return null;
  const h = mix(hashText(seed + ':strange'), block.cx, block.cz, day), roll = h % 5;
  if (roll === 0) return { kind: 'figure', fiction: true, x: block.cx * CHUNK + 4, z: block.cz * CHUNK + 12 + (h >>> 8) % 40, gone: 14 };
  if (roll === 1 && block.buildings.length) return { kind: 'flicker', fiction: true, building: block.buildings[(h >>> 8) % block.buildings.length].id, rate: 2 + (h >>> 16) % 4 };
  return null;
}
export const STRANGE_NOTE = 'Strange hours are fiction. They are scenery in the Forgotten District at night and change nothing real.';
