import { createRequire } from 'node:module';
const prefs = createRequire(import.meta.url)('../../src/core/city-prefs.js');
const { validKeys, keyLabel, keyOf, actionFor, DEFAULT_KEYS } = await import('../../src/core/city/controls.mjs');
const F = prefs.FILE, keys = (more) => ({ ...DEFAULT_KEYS, ...more }), { enter, ...before } = DEFAULT_KEYS;
void enter;
export default {
  open: (dir) => ({ dir }),
  call({ dir }, op, a) {
    if (op === 'load') return prefs.load(dir);
    if (op === 'save') return prefs.save(dir, a[0]);
    if (op === 'merge') return prefs.merge(prefs.load(dir), a[0]);
    return { validKeys, keyOf, keyLabel, actionFor }[op](...a);
  },
  cases: [
    { name: 'choices saved and read', steps: [['load'], ['save', [{ preset: 'cine', mode: 'iso', fov: 90, sensitivity: 11, invertY: true, minimap: 'no', clock: 'night', weather: 'hail', season: 'winter', streetLife: 'busy', overlay: 'usage', more: 1 }]], ['@files'], ['load'], ['save', [null]], ['save', [[]]], ['save', ['x']], ['save', [{ fov: 50.5, keys: 5 }]], ['save', [{ preset: 'ps2' }]], ['load']] },
    { name: 'files that are old or damaged', steps: ['{', 'null', '5', '[]', '', '{"preset":"ps2"}', '{"preset":"ps2","made":2}', '{"preset":"ps2","made":null}', '\ufeff{"fov":60}', '{"fov":60,"keys":{"forward":["w"]}}', JSON.stringify({ keys: before }), JSON.stringify({ keys: { ...before, sink: ['r'] } }), JSON.stringify({ keys: keys({ sink: ['z'] }) })].flatMap((t) => [['@write', [F, t]], ['load']]) },
    { name: 'a change from the window', steps: [['save', [{ fov: 60, keys: keys({ sink: ['z'] }) }]], ['merge', [{ fov: 80 }]], ['merge', [{ fov: 5, labels: false }]], ['merge', [null]], ['merge', [[]]], ['merge', [{ keys: before }]], ['merge', [{ keys: null }]], ['merge', [{ keys: keys({ sink: ['q', 'Delete'] }) }]]] },
    { name: 'key maps and keys', steps: [keys(), null, [], {}, keys({ map: [] }), keys({ map: ['1', '2', '3', '4'] }), keys({ map: ['M'] }), keys({ map: ['?'] }), keys({ map: ['é'] }), keys({ map: ['Escape'] }), keys({ map: [5] }), keys({ map: ['1', '1'] }), keys({ map: ['w'] }), keys({ sink: [' '] }), keys({ sink: ['ArrowUp'] }), keys({ dance: ['1'] })].map((k) => ['validKeys', [k]])
      .concat(['w', 'W', ' ', 'ArrowUp', 'Tab', '?', 'ab', '', '🌃', 'É', '~', '\u007f', 'K'].map((k) => ['keyOf', [k]]), [' ', 'w', 'ArrowUp', 'Shift', '+'].map((k) => ['keyLabel', [k]]), ['W', 'Enter', 'r', 'q', 'Tab'].map((k) => ['actionFor', [DEFAULT_KEYS, k]]), [['actionFor', [{}, 'w']]]) },
  ],
};
