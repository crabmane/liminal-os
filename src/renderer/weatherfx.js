// How the world looks and sounds for the live weather at the place chosen in Settings.
// current: the kernel's weatherCache.current ({ temp, code, text, wind }), or null when weather is off or not
// fetched yet; then the world keeps its usual damp night.

// The usual look: dark sky, fog from 10 to 58 m, the soft rain sound at its normal level, nothing falling.
export const DEFAULT_LOOK = { kind: 'default', rain: 0, snow: 0, fogNear: 10, fogFar: 58, sky: 0x040507, lightning: false, wind: 0, rainSound: 1, label: '' };

const LOOKS = {
  clear: { rain: 0, snow: 0, fogNear: 14, fogFar: 75, sky: 0x05070b, rainSound: 0 },
  cloudy: { rain: 0, snow: 0, fogNear: 10, fogFar: 58, sky: 0x040507, rainSound: 0 },
  fog: { rain: 0, snow: 0, fogNear: 2, fogFar: 22, sky: 0x101214, rainSound: 0 },
  drizzle: { rain: 0.3, snow: 0, fogNear: 8, fogFar: 48, sky: 0x050608, rainSound: 0.6 },
  rain: { rain: 0.65, snow: 0, fogNear: 7, fogFar: 42, sky: 0x050608, rainSound: 1.3 },
  heavy: { rain: 1, snow: 0, fogNear: 5, fogFar: 32, sky: 0x060709, rainSound: 2 },
  snow: { rain: 0, snow: 0.7, fogNear: 6, fogFar: 38, sky: 0x0c0e12, rainSound: 0 },
  storm: { rain: 1, snow: 0, fogNear: 5, fogFar: 34, sky: 0x050609, rainSound: 2.2, lightning: true },
};

// WMO weather code (as Open-Meteo reports it) to a kind of look.
export function kindFor(code) {
  if (code == null) return 'default';
  if (code <= 1) return 'clear';
  if (code <= 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ([61, 63, 66, 80, 81].includes(code)) return 'rain';
  if ([65, 67, 82].includes(code)) return 'heavy';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}

export function lookFor(current, place = '') {
  if (!current) return DEFAULT_LOOK;
  const kind = kindFor(current.code);
  if (kind === 'default') return DEFAULT_LOOK;
  const where = place ? place.split(',')[0].toUpperCase() : '';
  const temp = Number.isFinite(current.temp) ? ` ${Math.round(current.temp)}°C` : '';
  // Wind tilts the rain and pushes the snow: 0 at calm, 1 at 60 km/h or more.
  const wind = Number.isFinite(current.wind) ? Math.min(1, Math.max(0, current.wind / 60)) : 0;
  return { kind, lightning: false, ...LOOKS[kind], wind, label: `${where}${temp} ${String(current.text ?? '').toUpperCase()}`.trim() };
}
