// Calendar weather: nothing is fetched without a place, forecasts are cached for 30 minutes,
// failures keep the last forecast, and alerts come only from fixed thresholds.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Kernel } = require('../src/kernel/kernel');
const { calendarEvents } = require('../src/kernel/calendar');
const { alertsFor } = require('../src/kernel/weather');

const PLACE = { name: 'Berlin, State of Berlin, Germany', lat: 52.52, lon: 13.41, timezone: 'Europe/Berlin' };
const FORECAST = {
  current: { temperature_2m: 2.2, weather_code: 61 },
  daily: { time: ['2027-01-04', '2027-01-05', '2027-01-06'], weather_code: [3, 95, 61], temperature_2m_max: [4.1, 9, 2],
    temperature_2m_min: [-1.2, 3, -20], precipitation_sum: [0, 12, 31.5], wind_gusts_10m_max: [20, 80, 30] },
};

function setup(reply = () => FORECAST) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-wx-'));
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const body = await reply(url);
    return { ok: body !== 500, status: body === 500 ? 500 : 200, json: async () => body };
  };
  const k = new Kernel({ dataDir: path.join(base, 'data'), findCli: () => 'x', fetch });
  return { k, calls, done: () => { k.close(); fs.rmSync(base, { recursive: true, force: true }); } };
}

test('no place, no requests and no weather in the calendar', async () => {
  const { k, calls, done } = setup();
  assert.equal(await k.weather.refresh(), null);
  assert.deepEqual(calls, []);
  const c = calendarEvents(k, { from: Date.UTC(2027, 0, 1), to: Date.UTC(2027, 1, 1) });
  assert.equal(c.events.length, 0);
  assert.equal(c.weather.place, null);
  done();
});

test('place search sends only the typed name and returns rounded coordinates', async () => {
  const { k, calls, done } = setup(() => ({ results: [{ name: 'Berlin', admin1: 'State of Berlin', country: 'Germany', latitude: 52.52437, longitude: 13.41053, timezone: 'Europe/Berlin' }] }));
  assert.deepEqual(await k.weather.search('Berlin'), [PLACE]);
  assert.match(calls[0], /^https:\/\/geocoding-api\.open-meteo\.com\/v1\/search\?name=Berlin&/);
  await assert.rejects(k.weather.search('B'), /two letters/);
  assert.throws(() => k.weather.setPlace({ ...PLACE, lat: 200 }), /not valid/);
  done();
});

test('the forecast becomes daily items and threshold alerts, cached for 30 minutes', async () => {
  const { k, calls, done } = setup();
  await k.weather.setPlace(PLACE);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /latitude=52\.52&longitude=13\.41/);
  await k.weather.refresh(Date.now() + 60e3);
  assert.equal(calls.length, 1, 'within 30 minutes: no new request');
  await k.weather.refresh(Date.now() + 31 * 60e3);
  assert.equal(calls.length, 2);
  const c = calendarEvents(k, { from: new Date(2027, 0, 1).getTime(), to: new Date(2027, 1, 1).getTime() });
  const w = c.events.filter((e) => e.kind === 'weather').map((e) => e.title);
  assert.deepEqual(w, ['Overcast -1–4°C', 'Thunderstorm 3–9°C', 'Light rain -20–2°C']);
  const a = c.events.filter((e) => e.kind === 'alert');
  assert.deepEqual(a.map((e) => [new Date(e.at).getDate(), e.title]), [[5, 'Thunderstorm · Wind gusts to 80 km/h'], [6, 'Heavy rain (31.5 mm) · Severe cold, down to -20°C']]);
  assert.ok(c.events.every((e) => e.privacy === 'public' && e.allDay && e.status));
  assert.deepEqual([c.weather.place, c.weather.current.text, c.weather.error], [PLACE.name, 'Light rain', null]);
  done();
});

test('a failed refresh keeps the last forecast and reports the error; clearing the place stops everything', async () => {
  let fail = false;
  const { k, calls, done } = setup(() => (fail ? 500 : FORECAST));
  await k.weather.setPlace(PLACE);
  fail = true;
  const c = await k.weather.refresh(Date.now(), { force: true });
  assert.equal(c.days.length, 3);
  assert.match(c.error, /answered 500/);
  await k.weather.setPlace(null);
  const n = calls.length;
  assert.equal(await k.weather.refresh(Date.now() + 99 * 60e3), null);
  assert.equal(calls.length, n);
  assert.equal(calendarEvents(k, { from: new Date(2027, 0, 1).getTime(), to: new Date(2027, 1, 1).getTime() }).events.length, 0);
  done();
});

test('alert thresholds', () => {
  const calm = { code: 2, precip: 5, gust: 40, tmax: 20, tmin: 5 };
  assert.deepEqual(alertsFor(calm), []);
  assert.deepEqual(alertsFor({ ...calm, tmax: 35 }), ['Heat, up to 35°C']);
  assert.deepEqual(alertsFor({ ...calm, code: 75 }), ['Heavy snow']);
  assert.deepEqual(alertsFor({ ...calm, code: 67 }), ['Freezing rain']);
  assert.deepEqual(alertsFor({ ...calm, gust: 74.9 }), []);
});

const DENVER = { name: 'Denver, Colorado, United States', lat: 39.74, lon: -104.98, timezone: 'America/Denver', country: 'US' };
const NWS = (onset, ends) => ({ features: [{ properties: { id: 'urn:1', event: 'Winter Storm Warning', severity: 'Severe', headline: 'Winter Storm Warning until Wednesday', onset: new Date(onset).toISOString(), ends: new Date(ends).toISOString() } }] });

test('a US place gets °F and mph, and official NWS alerts replace the derived ones on their days', async () => {
  const onset = new Date(2027, 0, 5, 18).getTime(), ends = new Date(2027, 0, 6, 9).getTime();
  const { k, calls, done } = setup((url) => (url.startsWith('https://api.weather.gov/') ? NWS(onset, ends) : FORECAST));
  await k.weather.setPlace(DENVER);
  const nws = calls.find((u) => u.startsWith('https://api.weather.gov/alerts/active?point=39.74,-104.98'));
  assert.ok(nws, 'asked the NWS for this point only');
  const c = calendarEvents(k, { from: new Date(2027, 0, 1).getTime(), to: new Date(2027, 1, 1).getTime() });
  assert.equal(c.weather.units, 'us');
  assert.deepEqual(c.events.filter((e) => e.kind === 'weather').map((e) => e.title), ['Overcast 30–39°F', 'Thunderstorm 37–48°F', 'Light rain -4–36°F']);
  const alerts = c.events.filter((e) => e.kind === 'alert');
  assert.deepEqual(alerts.map((e) => [new Date(e.at).getDate(), e.official ?? false]), [[5, true], [6, true]], 'the NWS alert covers the 5th and 6th, so the derived ones are left out');
  assert.match(alerts[0].title, /^Winter Storm Warning \(NWS, until /);
  assert.deepEqual([alerts[0].status, alerts[0].detail], ['official · Severe', 'Winter Storm Warning until Wednesday']);
  assert.deepEqual(k.weather.activeOfficial(onset + 3600e3).map((a) => a.event), ['Winter Storm Warning']);
  assert.deepEqual(k.weather.activeOfficial(ends + 1), []);
  k.setSetting('weatherUnits', 'metric');
  assert.equal(calendarEvents(k, { from: new Date(2027, 0, 1).getTime(), to: new Date(2027, 1, 1).getTime() }).events[0].title, 'Overcast -1–4°C', 'the user can choose metric');
  done();
});

test('outside the US no NWS request is made; an NWS failure keeps the forecast and the last alerts', async () => {
  let nwsDown = false;
  const { k, calls, done } = setup((url) => (url.startsWith('https://api.weather.gov/') ? (nwsDown ? 500 : NWS(Date.now() - 3600e3, Date.now() + 3600e3)) : FORECAST));
  await k.weather.setPlace(PLACE);
  assert.ok(!calls.some((u) => u.includes('weather.gov')));
  await k.weather.setPlace(DENVER);
  nwsDown = true;
  const c = await k.weather.refresh(Date.now(), { force: true });
  assert.deepEqual([c.days.length, c.error, c.official.length], [3, null, 1]);
  assert.match(c.officialError, /answered 500/);
  done();
});

test('derived alert text follows the units', () => {
  assert.deepEqual(alertsFor({ code: 2, precip: 40, gust: 80, tmax: 36, tmin: -20 }, 'us'),
    ['Heavy rain (1.6 in)', 'Wind gusts to 50 mph', 'Heat, up to 97°F', 'Severe cold, down to -4°F']);
});
