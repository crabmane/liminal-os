'use strict';
// Only the main process can talk to the provider. No URLs, names, tokens,
// response text or request errors cross the bridge. Persist coarse consent only.
const fs = require('node:fs');
const path = require('node:path');
const netLog = require('./net-log');
const MINUTE = 60000;
const CODES = new Set([0,1,2,3,45,48,51,53,55,56,57,61,63,65,66,67,71,73,75,77,80,81,82,85,86,95,96,99]);
const between = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;

function grid(lat, lon) {
  if (!between(lat,-90,90) || !between(lon,-180,180)) throw Error('Check latitude and longitude.');
  return { lat: Number(lat.toFixed(1)), lon: Number(lon.toFixed(1)) };
}

function reading(data, now) {
  const c = data?.current;
  if (!CODES.has(c?.weather_code) || ![0,1].includes(c.is_day) ||
      !between(c.time, now/1000-1800, now/1000+300) || !between(c.temperature_2m,-100,100) ||
      !between(c.cloud_cover,0,100) || !between(c.wind_speed_10m,0,500) ||
      !between(c.wind_direction_10m,0,360) || !between(c.precipitation,0,500)) throw Error('Invalid weather data.');
  const solar = [];
  for (let i = 0; i < 2; i++) {
    const rise = data.daily?.sunrise?.[i], set = data.daily?.sunset?.[i];
    if (between(rise,c.time-86400,c.time+172800) && between(set,rise+1,rise+86400)) {
      solar.push([rise * 1000,set * 1000]);
    }
  }
  return { time:c.time*1000, code:c.weather_code, day:!!c.is_day, celsius:c.temperature_2m,
    clouds:c.cloud_cover, wind:c.wind_speed_10m, direction:c.wind_direction_10m, mm:c.precipitation, solar };
}

async function forecast(point, signal, request) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude:point.lat, longitude:point.lon,
    current:'weather_code,temperature_2m,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m,is_day',
    daily:'sunrise,sunset', timeformat:'unixtime', timezone:'auto', forecast_days:'2',
  }).toString();
  const res = await netLog.sent({ to:url, why:'weather', by:'weather' }, () => request(url,{ signal, redirect:'error', credentials:'omit', cache:'no-store' }));
  if (!res.ok) { await res.body?.cancel(); throw Error('Weather unavailable.'); }
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    if ((size += chunk.byteLength) > 32768) throw Error('Oversized forecast.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function weatherStation(dir, { confirm, now = Date.now, request = fetch }) {
  const file = path.join(dir,'weather-location.json');
  let point = null, sample = null, status = 'off', due = 0, active, prompting = false, revision = 0;
  try {
    const pref = JSON.parse(fs.readFileSync(file,'utf8'));
    if (pref?.enabled === true && pref.version === 1) {
      point = grid(pref.lat,pref.lon);
      status = 'connecting';
    }
  } catch { /* No opt-in or malformed preference. */ }

  function view() {
    const time = now();
    if (sample && !between(sample.time,time-30*MINUTE,time+5*MINUTE)) {
      sample = null;
      status = 'offline';
      due = 0;
    }
    if (point && !active && (time >= due || due-time > 15*MINUTE)) {
      const controller = active = new AbortController();
      const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]);
      forecast(point,signal,request).then(data => {
        if (active !== controller) return;
        sample = reading(data,now());
        status = 'current';
        due = now()+15*MINUTE;
      }).catch(() => {
        if (active !== controller) return;
        status = sample ? 'cached' : 'offline';
        due = now()+3*MINUTE;
      }).finally(() => { if (active === controller) active = null; });
    }
    return { point, sample, status, pending:!!active };
  }

  async function enable(lat,lon) {
    const next = grid(lat,lon);
    if (prompting || point) throw Error('Disconnect weather before changing locations.');
    const version = revision;
    prompting = true;
    try {
      if (await confirm(next) && version === revision) {
        fs.mkdirSync(dir,{recursive:true});
        const tmp = file + '.' + process.pid + '.tmp';
        fs.writeFileSync(tmp,JSON.stringify({ version:1, enabled:true, ...next }),{ mode:0o600, flag:'wx' });
        try { fs.renameSync(tmp,file); } finally { fs.rmSync(tmp,{force:true}); }
        point = next;
        status = 'connecting';
        due = 0;
      }
    } finally { prompting = false; }
    return view();
  }

  function disable() {
    revision++;
    active?.abort();
    point = sample = active = null;
    status = 'off';
    fs.rmSync(file,{force:true});
    return view();
  }
  return { view, enable, disable };
}
module.exports = { weatherStation, grid, reading };
