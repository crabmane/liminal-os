// Weather for the calendar (spec §83), from Open-Meteo (free, no key). Off until the user picks a place:
// nothing is sent before that, and afterwards only that place's name (when searching) or its coordinates.
// Open-Meteo has no official warnings, so "alerts" here are derived from the forecast by fixed thresholds
// and say so; they are not issued by a weather service.
const GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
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

// Fixed thresholds; each returns the reason, or null.
function alertsFor(d) {
  const out = [];
  if ([95, 96, 99].includes(d.code)) out.push(describe(d.code));
  if ([66, 67].includes(d.code)) out.push('Freezing rain');
  if ([75, 86].includes(d.code)) out.push('Heavy snow');
  if ([65, 82].includes(d.code) || d.precip >= 30) out.push(`Heavy rain (${d.precip ?? '?'} mm)`);
  if (d.gust >= 75) out.push(`Wind gusts to ${Math.round(d.gust)} km/h`);
  if (d.tmax >= 35) out.push(`Heat, up to ${Math.round(d.tmax)}°C`);
  if (d.tmin <= -15) out.push(`Severe cold, down to ${Math.round(d.tmin)}°C`);
  return [...new Set(out)];
}

function validPlace(p) {
  return p === null || (p && typeof p === 'object' && typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 160
    && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180
    && typeof p.timezone === 'string' && /^[A-Za-z0-9_+\-/]{1,64}$/.test(p.timezone));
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
      const cache = { place: p.name, fetchedAt: now, error: null, current: r.current ? { temp: r.current.temperature_2m, code: r.current.weather_code, wind: r.current.wind_speed_10m ?? null, text: describe(r.current.weather_code) } : null, days };
      this.k.setSetting('weatherCache', cache);
      return cache;
    } catch (e) {
      const cache = { ...(prev && prev.place === p.name ? prev : { place: p.name, current: null, days: [] }), fetchedAt: now, error: String(e.message).slice(0, 200) };
      this.k.setSetting('weatherCache', cache);
      return cache;
    }
  }

  async get(url) {
    const res = await this.fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
    return res.json();
  }

  // Calendar items for the days in [from, to): one forecast item a day, plus one alert item per day that has any.
  // A day is placed at local noon, so it falls on the right date in this computer's time zone.
  events(from, to) {
    const c = this.k.getSetting('weatherCache');
    if (!c) return [];
    const out = [];
    for (const d of c.days) {
      const [y, m, day] = d.date.split('-').map(Number);
      const at = new Date(y, m - 1, day, 12).getTime();
      if (at < from || at >= to) continue;
      const temps = d.tmax != null ? ` ${Math.round(d.tmin)}–${Math.round(d.tmax)}°C` : '';
      out.push({ id: `weather-${d.date}`, at, allDay: true, kind: 'weather', title: `${describe(d.code)}${temps}`, status: 'forecast', projectId: null, place: c.place, privacy: 'public' });
      const a = alertsFor(d);
      if (a.length) out.push({ id: `alert-${d.date}`, at, allDay: true, kind: 'alert', title: a.join(' · '), status: 'derived from forecast', projectId: null, place: c.place, privacy: 'public' });
    }
    return out;
  }
}

module.exports = { Weather, alertsFor, describe, validPlace, REFRESH_MS };
