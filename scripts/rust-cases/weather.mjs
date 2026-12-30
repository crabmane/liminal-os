import { createRequire } from 'node:module';
const { weatherStation, grid, reading } = createRequire(import.meta.url)('../../src/core/weather.js');
const T = 1_767_000_000_000, S = T / 1000, MIN = 60000, F = 'weather-location.json';
const cur = { time: S, weather_code: 61, is_day: 1, temperature_2m: 12.5, cloud_cover: 80, wind_speed_10m: 14, wind_direction_10m: 270, precipitation: 0.4 };
const data = (more, daily) => ({ current: { ...cur, ...more }, daily: daily ?? { sunrise: [S - 3600, S + 82800], sunset: [S + 30000, S + 116400] } });
const settle = () => new Promise((ok) => setImmediate(() => setImmediate(ok)));
export default {
  open(dir, now) {
    const at = { answer: null, asked: [], yes: true, shown: null };
    at.station = weatherStation(dir, { now, confirm: async (p) => { at.shown = p; return at.yes; }, request: async (url) => {
      at.asked.push(String(url));
      if (at.answer === null) throw Error('down');
      const text = typeof at.answer === 'string' ? at.answer : JSON.stringify(at.answer);
      return { ok: true, body: (async function* () { yield Buffer.from(text.slice(0, 7)); yield Buffer.from(text.slice(7)); })() };
    } });
    return at;
  },
  async call(at, op, a) {
    if (op === 'grid') return grid(...a);
    if (op === 'reading') return reading(...a);
    if (op === 'answer') { at.answer = a[1] ? a[0].repeat(a[1]) : a[0]; return null; }
    if (op === 'asked') return at.asked.splice(0);
    if (op === 'enable') { at.yes = a[2] !== false; at.shown = null; const v = structuredClone(await at.station.enable(a[0], a[1])); await settle(); return [at.shown, v]; }
    if (op === 'view' || op === 'disable') { const v = structuredClone(at.station[op]()); await settle(); return v; }
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'a rounded place', steps: [[29.4241, -98.4936], [0.05, -0.05], [0.25, 0.35], [-0.04, 0.04], [90, 180], [-90, -180], [89.96, 179.99], [90.01, 0], [0, 180.5], ['29', 0], [null, 0], [0], [29.45, -98.55]].map((x) => ['grid', x]) },
    { name: 'readings that could be true, and others', steps: [data(), data({}, {}), { current: cur }, data({}, { sunrise: [S], sunset: [S] }), data({}, { sunrise: [S - 86401, S], sunset: [S, S + 86401] }), data({}, { sunrise: ['x', S + 172800], sunset: [S, S + 172801] }), data({ time: S - 1800 }), data({ time: S - 1801 }), data({ time: S + 300 }), data({ time: S + 301 }), data({ time: S + 0.5 }), ...[{ weather_code: 4 }, { weather_code: '61' }, { weather_code: null }, { is_day: 2 }, { is_day: true }, { is_day: 0 }, { temperature_2m: -101 }, { temperature_2m: '5' }, { cloud_cover: 101 }, { wind_speed_10m: -1 }, { wind_direction_10m: 361 }, { precipitation: null }].map((m) => data(m)), {}, null, [], { current: null }].map((d) => ['reading', [d, T]]) },
    { name: 'from off to current and back', now: T, steps: [['view'], ['disable'], ['enable', [29.4241, -98.4936, false]], ['@files'], ['answer', [data()]], ['enable', [29.4241, -98.4936]], ['asked'], ['@files'], ['view'], ['enable', [1, 1]], ['enable', [99, 1]], ['@clock', [T + 15 * MIN - 1]], ['view'], ['asked'], ['answer', [null]], ['@clock', [T + 15 * MIN]], ['view'], ['view'], ['asked'], ['@clock', [T + 18 * MIN]], ['view'], ['view'], ['@clock', [T + 30 * MIN + 1]], ['view'], ['view'], ['answer', [data({ time: S + 1830 })]], ['@clock', [T + 40 * MIN]], ['view'], ['view'], ['@reopen'], ['view'], ['view'], ['disable'], ['@files'], ['view'], ['asked'], ['@reopen'], ['view']] },
    { name: 'answers that are no forecast', now: T, steps: [['enable', [1, 2]], ['view'], ...[['answer', ['not json']], ['answer', [{}]], ['answer', [data({ weather_code: 4 })]], ['answer', [' ', 32769]], ['answer', [JSON.stringify(data()) + ' '.repeat(32768 - JSON.stringify(data()).length)]]].flatMap((x, i) => [x, ['@clock', [T + (i + 1) * 3 * MIN]], ['view'], ['view']]), ['@clock', [T - 60 * MIN]], ['view'], ['view']] },
    { name: 'the saved place', now: T, steps: ['{"version":1,"enabled":true,"lat":1.26,"lon":2}', '{"version":1,"enabled":true,"lat":91,"lon":2}', '{"version":1,"enabled":"yes","lat":1,"lon":2}', '{"version":2,"enabled":true,"lat":1,"lon":2}', '{"version":1,"enabled":true}', '\ufeff{"version":1,"enabled":true,"lat":1,"lon":2}', 'null', '', '{'].flatMap((t) => [['@write', [F, t]], ['@reopen'], ['view'], ['asked']]) },
  ],
};
