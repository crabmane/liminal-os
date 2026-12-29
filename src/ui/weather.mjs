import { applySky } from './comfort.mjs';

export function condition(s) {
  if (s.code >= 95) return 'Thunderstorm';
  if ([71,73,75,77,85,86].includes(s.code)) return 'Snow';
  if ([56,57,66,67].includes(s.code)) return 'Freezing rain';
  if (s.code >= 51 || s.mm > 0) return s.code < 60 && s.code >= 51 ? 'Drizzle' : 'Rain';
  if (s.code >= 45) return 'Fog';
  return ['Clear','Mostly clear','Partly cloudy','Overcast'][s.code];
}

export function phase(s, now) {
  if (!s) return null;
  const edge = 30 * 60000;
  for (const [rise, set] of s.solar) {
    if (Math.abs(now-rise) < edge) return 'dawn';
    if (Math.abs(now-set) < edge) return 'dusk';
    if (now >= rise && now < set) return 'day';
  }
  return s.day ? 'day' : 'night';
}

export function atmosphere(s) {
  const label = condition(s);
  const fall = label === 'Snow' ? 'snow' : (s.code >= 51 || s.mm > 0) ? 'rain' : 'dry';
  const drift = -Math.sin(s.direction*Math.PI/180)*Math.min(120,s.wind*2.5);
  return { label, fall, drift, mist:label === 'Fog' ? .26 : s.clouds*.00085,
    strength:Math.min(.65,.18+s.mm*.15), clouds:s.clouds };
}

export function weatherDesk(doc, call) {
  let state = {status:'off'}, revision = 0, next = 0, busy = false, pending = false;
  let description = 'Weather off · device clock', previous = '';
  const stamp = doc.getElementById('sky-badge');
  const layer = doc.getElementById('sky-layer');

  function paint(now) {
    const s = state.sample;
    const valid = s && now-s.time <= 1800000 && s.time-now <= 300000;
    const sky = valid ? atmosphere(s) : null;
    const light = valid ? phase(s,now) : null;
    const key = [state.status,s?.time,light,!!valid,!!state.point].join('/');
    if (key === previous) return;
    previous = key;
    applySky(light,sky);
    let short = 'Weather off';
    if (valid) {
      const prefix = state.status === 'cached' ? 'Cached' : 'Current model';
      short = sky.label + ' · ' + Math.round(s.celsius*1.8+32) + '°F';
      description = prefix + ' · ' + short + ' / ' + s.celsius + '°C · wind ' +
        Math.round(s.wind*.621371) + ' mph · ' + new Date(s.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) + ' device time · Open-Meteo';
      if (state.status === 'cached') short = 'Cached · ' + short;
    } else if (state.point) {
      short = state.status === 'connecting' ? 'Connecting…' : 'Weather offline';
      description = short + ' · device clock · retrying automatically';
    } else description = state.held ? 'Weather held by safe mode · device clock' : 'Weather off · device clock';
    if (stamp) {
      stamp.hidden = !state.point;
      stamp.textContent = short;
      stamp.title = description;
    }
    if (layer) {
      layer.hidden = !sky;
      if (sky) {
        layer.dataset.fall = sky.fall;
        layer.style.setProperty('--mist',String(sky.mist));
        layer.style.setProperty('--drift',sky.drift+'px');
        layer.style.setProperty('--strength',String(sky.strength));
      }
    }
    for (const el of doc.querySelectorAll('[data-weather-status]')) el.textContent = description;
    for (const el of doc.querySelectorAll('[data-weather-controls]')) sync(el);
  }

  function sync(root) {
    const live = !!state.point;
    root.querySelector('[data-location]').hidden = live || !!state.held;
    root.querySelector('[data-weather-toggle]').textContent = live ? 'Disconnect and forget' : 'Enable live weather';
    root.querySelector('[data-weather-toggle]').disabled = pending || !!state.held;
    root.querySelector('[data-weather-point]').textContent = live ? 'Using ' + state.point.lat + '°, ' + state.point.lon + '°'
      : state.held ? 'Held by safe mode until you restart. A saved choice is kept.' : '';
    root.querySelector('[data-weather-status]').textContent = description;
  }

  function receive(value) {
    if (!value?.status) return;
    state = value;
    previous = '';
    next = Date.now() + (value.pending ? 1000 : 15000);
    paint(Date.now());
  }

  function tick(now) {
    if (state.point) paint(now);
    if (busy || pending || (now < next && next-now <= 15000)) return;
    if (next && !state.point) return;
    next = now+15000;
    const token = revision;
    busy = true;
    void call('weatherGet').then(value => {
      if (token === revision) receive(value);
    }).catch(() => {}).finally(() => { busy = false; });
  }

  function panel({node,button,text,row}) {
    const root = node('fieldset',null,{'data-weather-controls':''});
    const coord = (name,min,max) => node('input', null, {type:'number',step:'any',min,max,placeholder:name,'aria-label':name});
    const lat = coord('Latitude',-90,90), lon = coord('Longitude',-180,180);
    const fields = node('div',null,{'data-location':''});
    fields.append(text('Enter a nearby city center in decimal degrees. West and south are negative.',true),row(lat,lon));
    const message = node('p','',{role:'status'});
    const toggle = button('', async () => {
      if (pending) return;
      const off = !!state.point;
      if (!off && (!lat.value.trim() || !lon.value.trim() || !(Math.abs(+lat.value)<=90 && Math.abs(+lon.value)<=180))) {
        message.textContent = 'Latitude must be between −90 and 90 and longitude between −180 and 180.';
        return;
      }
      pending = true;
      revision++;
      message.textContent = '';
      sync(root);
      try {
        const value = off ? await call('weatherDisable') : await call('weatherEnable',+lat.value,+lon.value);
        receive(value);
        if (off || state.point) lat.value = lon.value = '';
      } catch {
        next = 0;
        message.textContent = 'Weather settings could not be saved. Check your local profile.';
      } finally {
        pending = false;
        sync(root);
      }
    });
    toggle.setAttribute('data-weather-toggle','');
    root.append(node('legend','Live weather'),node('p','',{'data-weather-status':''}),
      node('p','',{'data-weather-point':''}),fields,toggle,message,
      text('Optional · Open-Meteo · CC BY 4.0 · non-commercial. Sends a rounded location (0.1°) about every 15 minutes and on retries. Saved across worlds on this device. Follow local time uses the selected location’s sunrise and sunset. Fixed lighting stays fixed.',true));
    sync(root);
    return root;
  }
  return { tick, panel, summary:() => description };
}
