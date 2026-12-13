// Weather for the calendar (spec §83), from Open-Meteo (free, no key). Off until the user picks a place:
// nothing is sent before that, and afterwards only that place's name (when searching) or its coordinates.
// Open-Meteo has no official warnings, so "alerts" here are derived from the forecast by fixed thresholds
// and say so; they are not issued by a weather service.
const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
// Official alerts for US places: the National Weather Service (free, no key; it asks callers to name themselves).
const NWS = 'https://api.weather.gov/alerts/active';
const NWS_AGENT = 'LIMINAL-OS desktop app (weather alerts)';
const REFRESH_MS = 30 * 60e3;

// WMO weather codes, as Open-Meteo reports them.
const CODES = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Heavy freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers', 82: 'Violent rain showers',
  85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail',
};
const describe = (code) => CODES[code] ?? 'Unknown';

// 'us' (°F, mph, in) or 'metric' (°C, km/h, mm). 'auto' follows the place: US places get US units.
const unitsFor = (place, pref = 'auto') => (pref === 'us' || pref === 'metric' ? pref : place?.country === 'US' ? 'us' : 'metric');
const fmt = {
  temp: (c, u) => (c == null ? '?' : `${Math.round(u === 'us' ? c * 9 / 5 + 32 : c)}°${u === 'us' ? 'F' : 'C'}`),
  speed: (k, u) => (u === 'us' ? `${Math.round(k / 1.609)} mph` : `${Math.round(k)} km/h`),
  rain: (mm, u) => (mm == null ? '?' : u === 'us' ? `${(mm / 25.4).toFixed(1)} in` : `${mm} mm`),
};

// Fixed thresholds (in metric, as the forecast comes); the text uses the user's units.
function alertsFor(d, u = 'metric') {
  const out = [];
  if ([95, 96, 99].includes(d.code)) out.push(describe(d.code));
  if ([66, 67].includes(d.code)) out.push('Freezing rain');
  if ([75, 86].includes(d.code)) out.push('Heavy snow');
  if ([65, 82].includes(d.code) || d.precip >= 30) out.push(`Heavy rain (${fmt.rain(d.precip, u)})`);
  if (d.gust >= 75) out.push(`Wind gusts to ${fmt.speed(d.gust, u)}`);
  if (d.tmax >= 35) out.push(`Heat, up to ${fmt.temp(d.tmax, u)}`);
  if (d.tmin <= -15) out.push(`Severe cold, down to ${fmt.temp(d.tmin, u)}`);
  return [...new Set(out)];
}

function validPlace(p) {
  return p === null || (p && typeof p === 'object' && typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 160
    && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180
    && typeof p.timezone === 'string' && /^[A-Za-z0-9_+\-/]{1,64}$/.test(p.timezone)
    && (p.country === undefined || /^[A-Z]{2}$/.test(p.country)));
}

class Weather {
  constructor(k, { fetch = globalThis.fetch } = {}) { this.k = k; this.fetch = fetch; this.busy = null; }

  place() { return this.k.getSetting('weatherPlace'); }

  async search(name) {
    const q = String(name ?? '').trim();
    if (q.length < 2 || q.length > 100) throw new Error('Type at least two letters of a place name.');
    const r = await this.get(`${GEO}?${new URLSearchParams({ name: q, count: '6', language: 'en', format: 'json' })}`);
    return (r.results ?? []).map((p) => ({
      name: [p.name, p.admin1, p.country].filter(Boolean).join(', ').slice(0, 160),
      lat: Math.round(p.latitude * 100) / 100, lon: Math.round(p.longitude * 100) / 100, timezone: p.timezone ?? 'auto',
      ...(/^[A-Z]{2}$/.test(p.country_code ?? '') ? { country: p.country_code } : {}),
    })).filter(validPlace);
  }

  setPlace(p) {
    if (!validPlace(p)) throw new Error('That place is not valid.');
    this.k.setSetting('weatherPlace', p);
    this.k.setSetting('weatherCache', null);
    return p ? this.refresh(Date.now(), { force: true }) : null;
  }

  // Fetches at most every 30 minutes; a failure keeps the last forecast and records the error.
  refresh(now = Date.now(), { force = false } = {}) {
    const p = this.place();
    if (!p) return Promise.resolve(null);
    const c = this.k.getSetting('weatherCache');
    if (!force && c && c.place === p.name && now - c.fetchedAt < REFRESH_MS) return Promise.resolve(c);
    this.busy ??= this.load(p, now).finally(() => { this.busy = null; });
    return this.busy;
  }

  async load(p, now) {
    const prev = this.k.getSetting('weatherCache');
    try {
      const r = await this.get(`${FORECAST}?${new URLSearchParams({
        latitude: String(p.lat), longitude: String(p.lon), timezone: p.timezone, forecast_days: '16',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max',
        current: 'temperature_2m,weather_code,wind_speed_10m',
      })}`);
      const d = r.daily ?? {};
      const days = (d.time ?? []).map((date, i) => ({
        date, code: d.weather_code?.[i] ?? null, tmax: d.temperature_2m_max?.[i] ?? null, tmin: d.temperature_2m_min?.[i] ?? null,
        precip: d.precipitation_sum?.[i] ?? null, gust: d.wind_gusts_10m_max?.[i] ?? null,
      })).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.code != null);
      const official = await this.official(p, prev);
      const cache = { place: p.name, fetchedAt: now, error: null, ...official, current: r.current ? { temp: r.current.temperature_2m, code: r.current.weather_code, wind: r.current.wind_speed_10m ?? null, text: describe(r.current.weather_code) } : null, days };
      this.k.setSetting('weatherCache', cache);
      return cache;
    } catch (e) {
      const cache = { ...(prev && prev.place === p.name ? prev : { place: p.name, current: null, days: [] }), fetchedAt: now, error: String(e.message).slice(0, 200) };
      this.k.setSetting('weatherCache', cache);
      return cache;
    }
  }

  // US places only. A failure keeps the alerts from the last good update and says so; the forecast still updates.
  async official(p, prev) {
    if (p.country !== 'US') return { official: [], officialError: null };
    try {
      const r = await this.get(`${NWS}?point=${p.lat},${p.lon}`, { 'user-agent': NWS_AGENT, accept: 'application/geo+json' });
      const official = (r.features ?? []).map((f) => f.properties ?? {}).filter((a) => a.event).slice(0, 20).map((a) => ({
        id: String(a.id ?? a.event).slice(0, 200), event: String(a.event).slice(0, 80), severity: String(a.severity ?? 'Unknown').slice(0, 20),
        headline: String(a.headline ?? a.event).slice(0, 300),
        onset: Date.parse(a.onset ?? a.effective) || null, ends: Date.parse(a.ends ?? a.expires) || null,
      }));
      return { official, officialError: null };
    } catch (e) {
      return { official: prev?.place === p.name ? prev.official ?? [] : [], officialError: String(e.message).slice(0, 200) };
    }
  }

  async get(url, headers = { accept: 'application/json' }) {
    const res = await this.fetch(url, { signal: AbortSignal.timeout(15000), headers });
    if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
    return res.json();
  }

  // Calendar items for the days in [from, to): one forecast item a day, plus one alert item per day that has any.
  // A day is placed at local noon, so it falls on the right date in this computer's time zone.
  units() { return unitsFor(this.place(), this.k.getSetting('weatherUnits')); }

  // Official alerts in force at a moment (for the world's HUD).
  activeOfficial(now = Date.now()) {
    const c = this.k.getSetting('weatherCache');
    return (c?.official ?? []).filter((a) => (a.onset ?? 0) <= now && (a.ends == null || a.ends > now));
  }

  events(from, to) {
    const c = this.k.getSetting('weatherCache');
    if (!c) return [];
    const u = this.units();
    const out = [];
    const officialDays = new Set();
    // An official alert shows on every local day it covers, until it ends.
    for (const a of c.official ?? []) {
      const start = new Date(a.onset ?? c.fetchedAt), last = a.ends ?? (a.onset ?? c.fetchedAt);
      for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12); d.getTime() - 12 * 3600e3 < last; d.setDate(d.getDate() + 1)) {
        const at = d.getTime();
        if (at < from || at >= to) continue;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        officialDays.add(key);
        const until = a.ends ? `, until ${new Date(a.ends).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : '';
        out.push({ id: `nws-${a.id}-${key}`, at, allDay: true, kind: 'alert', title: `${a.event} (NWS${until})`, detail: a.headline, status: `official · ${a.severity}`, official: true, projectId: null, place: c.place, privacy: 'public' });
      }
    }
    for (const d of c.days) {
      const [y, m, day] = d.date.split('-').map(Number);
      const at = new Date(y, m - 1, day, 12).getTime();
      if (at < from || at >= to) continue;
      const temps = d.tmax != null ? ` ${fmt.temp(d.tmin, u).replace(/°.$/, '')}–${fmt.temp(d.tmax, u)}` : '';
      out.push({ id: `weather-${d.date}`, at, allDay: true, kind: 'weather', title: `${describe(d.code)}${temps}`, status: 'forecast', projectId: null, place: c.place, privacy: 'public' });
      const a = alertsFor(d, u);
      if (a.length && !officialDays.has(d.date)) out.push({ id: `alert-${d.date}`, at, allDay: true, kind: 'alert', title: a.join(' · '), status: 'derived from forecast', projectId: null, place: c.place, privacy: 'public' });
    }
    return out;
  }
}

module.exports = { Weather, alertsFor, describe, validPlace, unitsFor, fmt, REFRESH_MS };
