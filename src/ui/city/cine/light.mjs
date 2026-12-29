// Where the Cinematic look's light comes from at an hour of the day: the sun or the moon, how strong
// it is and what colour the air leaves of it. Numbers only, so it is tested without a window.
const RG = 6.36e6, RA = 6.46e6, BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [0.65e-6, 1.88e-6, 0.085e-6];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
export const SUN_POWER = 20;
// What is left of white light that comes through the air from direction d down to the street.
export function throughAir(d, mist = 0) {
  if (d[1] <= -0.1) return [0, 0, 0];
  const p = [0, RG + 200, 0], b = p[1] * d[1], h = b * b - (p[1] * p[1] - RA * RA), far = -b + Math.sqrt(h), bm = 4.5e-6 * (1 + mist * 5);
  let r = 0, m = 0;
  for (let i = 0; i < 32; i++) { const t = far * ((i + 0.5) / 32) ** 2, dt = far * (((i + 1) / 32) ** 2 - (i / 32) ** 2), y = Math.max(0, Math.hypot(d[0] * t, p[1] + d[1] * t) - RG); r += Math.exp(-y / 8000) * dt; m += Math.exp(-y / 1300) * dt; }
  const low = Math.min(1, Math.max(0, (d[1] + 0.04) / 0.08));
  return BR.map((k, i) => Math.exp(-(k * r + bm * 1.1 * m + BO[i] * r)) * low);
}
// The sun over the city: it rises in the east at six, stands in the south at noon, no higher than 52
// degrees, and sets in the west at eighteen, so there is always a side of the street in the shade.
export function sunAt(hours) { const a = (hours - 6) / 12 * Math.PI, up = Math.sin(a); return unit([Math.cos(a) * 1.02, up * 0.86, Math.max(-0.2, up) * 0.62 + 0.16]); }
export const MOON = Object.freeze(unit([-0.52, 0.62, 0.42]));
// Everything the shaders need to light an hour under a sky ({ clouds, mist, fall, strength, wind } from
// atmosphere.mjs, or null for clear).
export function lightAt(hours, sky = null) {
  const clouds = Math.min(1, Math.max(0, sky?.clouds ?? 0)), mist = Math.min(1, Math.max(0, sky?.mist ?? 0)), sun = sunAt(hours), day = Math.min(1, Math.max(0, (sun[1] + 0.07) / 0.17)), night = 1 - day;
  const cover = (1 - Math.min(1, clouds * 1.12)) ** 1.4, white = throughAir(sun, mist), sunLight = white.map((v) => v * SUN_POWER * cover);
  const moonLight = [0.16, 0.20, 0.30].map((v) => v * (1 - 0.8 * clouds)), bySun = sun[1] > 0.015;
  return { sun, moon: MOON, day, night, clouds, mist, from: bySun ? sun : MOON, light: bySun ? sunLight : moonLight.map((v) => v * night), sunPower: [SUN_POWER, SUN_POWER, SUN_POWER], sunLight: white.map((v) => v * SUN_POWER * (1 - 0.55 * clouds)),
    soft: 0.012 + 0.10 * clouds, haze: 0.0011 + 0.0011 * night + mist * 0.012, hazeFall: 0.030 - 0.012 * mist, seeFar: 900 / (1 + mist * 9), lift: 1 + day * (0.30 * clouds + (sky?.fall === 'snow' ? 0.30 : 0)), wet: sky?.fall === 'rain' ? Math.min(1, 0.55 + (sky.strength ?? 0.5) * 0.5) : 0, snow: sky?.fall === 'snow' ? Math.min(1, 0.55 + (sky.strength ?? 0.5) * 0.5) : 0 };
}
