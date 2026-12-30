import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const display = require('../../src/core/display.js');
const F = display.FILE;
const some = { motion: 'reduce', effects: 'low', lighting: 'day', scale: 150, oledMinutes: 3, idleMinutes: 10, gpu: 'off', map: '3d', sound: { on: true, volume: 35, approval: false, done: true, failed: false }, desktopPins: ['command', 'city'] };
const loud = (...volumes) => volumes.map((volume) => ['merge', [some, { sound: { volume } }]]);
export default {
  open: (dir) => dir,
  call(dir, op, a) {
    if (op === 'about') return { file: display.FILE, choices: display.CHOICES, cues: display.CUES, defaults: display.DEFAULTS, ids: display.DESKTOP_APP_IDS };
    if (op === 'normalize') return display.normalize(...a);
    if (op === 'merge' || op === 'forSession') return display[op](...a);
    if (op === 'load') return display.load(dir);
    if (op === 'save') return display.save(dir, a[0]);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'the choices there are', steps: [['about'], ['load'], ['@files']] },
    { name: 'anything becomes a whole set', steps: [[], [null], [[]], ['nonsense'], [7], [{}], [some],
      [{ motion: 'spin', effects: 'ultra', lighting: 'noon', scale: 175, gpu: true, theme: 'x', map: '4d', sound: { on: 'yes', volume: 101, approval: 0, extra: 1 } }], [{ scale: '125' }], [{ scale: 125, idleMinutes: '10', oledMinutes: true }], [{ sound: { volume: 12.5 } }], [{ sound: null }], [{ sound: [] }], [{ sound: 'loud' }],
      [{ motion: 'wobble' }, some], [{}, some], [{}, { sound: { on: 1, volume: 'x', approval: 0 }, scale: 90, desktopPins: 'x' }], [{}, { sound: { on: '', approval: false } }], [{}, {}]].map((a) => ['normalize', a]) },
    { name: 'a change keeps the rest', steps: [{ effects: 'balanced', sound: { done: false } }, { motion: 'wobble', sound: { volume: -4 } }, 'nonsense', null, [], { sound: null }, { sound: [] }, { sound: { on: null, approval: 'no', failed: true } }, { idleMinutes: 2 }, { idleMinutes: 0 }, { oledMinutes: '1' }, { junk: 1 }, { motion: null }].map((c) => ['merge', [some, c]]) },
    { name: 'volumes the way JavaScript reads numbers', steps: loud(0, 100, 101, -1, '35', ' 12 ', '1e1', '+5', '-0', '.5e1', '5.', '', '  ', 'x', '1x', '0x10', '0b11', '0o17', '0x', '0x+1', 'inf', 'Infinity', 'nan', null, true, false, [], [7], ['8'], [[9]], [null], [true], [1, 2], {}) },
    { name: 'pins are the names of panels', steps: [['command'], ['desktop'], ['command', 'command'], ['settings', 'city', 'command'], ['expansion'], [5], [null], 'command', null, {}, [...display.DESKTOP_APP_IDS], [...display.DESKTOP_APP_IDS, 'command'], []].flatMap((desktopPins) => [['normalize', [{ desktopPins }]], ['merge', [some, { desktopPins }]]]).filter((_, i) => i % 2 || i < 20) },
    { name: 'a low-power start is never saved', steps: [['forSession', [some, true], 'low'], ['forSession', [some, false]], ['merge', [some, { $: 'low' }, true], 'next'], ['merge', [some, { $: 'low' }, false]], ['merge', [some, { map: 'flat', motion: 'full', oledMinutes: 5 }, true]], ['save', [{ $: 'next' }]], ['save', [{ $: 'low' }]], ['@files']] },
    { name: 'saved whole and read back', steps: [['save', [{ effects: 'low', scale: 125, sound: { on: true }, junk: 1 }]], ['@files'], ['load'], ['@reopen'], ['load'], ['save', [{ lighting: 'night' }]], ['load'], ['save', [null]], ['save', [some]], ['@files']] },
    { name: 'files that are old or broken', steps: ['{ not json', '', 'null', '[]', '"x"', '{"idleMinutes":10}', '{"scale":1.25e2,"scale":150.0}', '\ufeff{"scale":150}', '{"scale":150} x', '{"theme":"\\ud83c","map":"3d"}', '{"a":1e999,"map":"3d"}', '{"desktopPins":["command","gone"],"map":"3d"}', '{"a":' + '['.repeat(900) + ']'.repeat(900) + ',"map":"3d"}'].flatMap((t) => [['@write', [F, t]], ['load']]) },
  ],
};
