import test from 'node:test';
import assert from 'node:assert/strict';
import { lookFor, kindFor, DEFAULT_LOOK } from '../src/renderer/weatherfx.js';
import { mixFor } from '../src/renderer/audio.js';

test('weather codes map to looks', () => {
  const k = (c) => kindFor(c);
  assert.deepEqual([0, 2, 45, 53, 61, 65, 73, 86, 95, 99, null].map(k),
    ['clear', 'cloudy', 'fog', 'drizzle', 'rain', 'heavy', 'snow', 'snow', 'storm', 'storm', 'default']);
});

test('no live weather keeps the usual night; live weather sets rain, snow, fog, lightning and the HUD label', () => {
  assert.equal(lookFor(null), DEFAULT_LOOK);
  const storm = lookFor({ temp: 13.6, code: 95, text: 'Thunderstorm', wind: 90 }, 'Leeds, England, United Kingdom');
  assert.deepEqual([storm.kind, storm.rain, storm.lightning, storm.wind, storm.label], ['storm', 1, true, 1, 'LEEDS 14°C THUNDERSTORM']);
  const clear = lookFor({ temp: -2, code: 0, text: 'Clear' }, 'Oslo');
  assert.deepEqual([clear.rain, clear.snow, clear.rainSound, clear.lightning, clear.wind], [0, 0, 0, false, 0]);
  const snow = lookFor({ temp: -1, code: 73, text: 'Snow', wind: 30 });
  assert.deepEqual([snow.snow > 0, snow.rain, snow.wind, snow.label], [true, 0, 0.5, '-1°C SNOW']);
  assert.ok(lookFor({ code: 45 }).fogFar < DEFAULT_LOOK.fogFar, 'fog closes in');
});

test('the rain sound follows the weather, and stays as it was without live weather', () => {
  const on = { enabled: true, volume: 100 };
  const base = mixFor('FORECOURT', on).rain;
  assert.equal(mixFor('FORECOURT', on, DEFAULT_LOOK.rainSound).rain, base);
  assert.equal(mixFor('FORECOURT', on, 0).rain, 0, 'clear night: no rain sound');
  assert.equal(mixFor('FORECOURT', on, 2).rain, base * 2);
  assert.equal(mixFor('FORECOURT', on, 2).hum, mixFor('FORECOURT', on).hum, 'other layers untouched');
});

test('the world uses the place’s units and names an official warning in force', async () => {
  const { worldWeather } = await import('../src/renderer/weatherfx.js');
  const now = Date.now();
  const settings = { weatherUnits: 'auto', weatherPlace: { name: 'Denver, Colorado, United States', country: 'US' },
    weatherCache: { current: { temp: -5, code: 73, text: 'Snow' }, official: [
      { event: 'Winter Weather Advisory', severity: 'Moderate', onset: now - 1, ends: now + 1e6 },
      { event: 'Winter Storm Warning', severity: 'Severe', onset: now - 1, ends: now + 1e6 },
      { event: 'Old Warning', severity: 'Extreme', onset: now - 2e6, ends: now - 1e6 }] } };
  const look = worldWeather(settings, now);
  assert.equal(look.label, 'DENVER 23°F SNOW · ⚠ WINTER STORM WARNING +1');
  assert.equal(worldWeather({ ...settings, weatherUnits: 'metric' }, now).label.startsWith('DENVER -5°C'), true);
  assert.equal(worldWeather({ ...settings, weatherPlace: null }, now), DEFAULT_LOOK);
});
