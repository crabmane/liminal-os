import { createRequire } from 'node:module';
const profiles = createRequire(import.meta.url)('../../src/core/profiles.js');
const F = profiles.TASKS_FILE, pc = { cards: [], cpus: 8, totalMB: 16000, platform: 'linux', arch: 'x64', lowPower: false, softwareRenderer: false }, card = (vendor, totalMB) => ({ vendor, totalMB });
const window = profiles.PROFILES.filter((p) => p.display);
export default {
  open: (dir) => dir,
  call(dir, op, a) {
    if (op === 'words') return [profiles.PROFILES, profiles.LABELS, profiles.VALUE_LABELS];
    if (op === 'load') return profiles.loadTasks(dir);
    if (op === 'save') return profiles.saveTasks(dir, a[0]);
    if (op === 'profileOf' || op === 'recommend') return profiles[op](a[0]);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'the profiles and the words for them', steps: [['words']] },
    { name: 'the profile some settings equal', steps: [...window.flatMap((p) => [{ display: { ...p.display, motion: 'reduce' }, city: { ...p.city, keys: {} }, tasks: p.tasks }, { display: p.display, city: p.city, tasks: 8 }, { display: p.display, city: { ...p.city, passersBy: !p.city.passersBy }, tasks: p.tasks }]), { display: {}, city: {}, tasks: 1 }, { display: window[0].display, city: window[0].city, tasks: '1' }, { display: { effects: 'low' }, city: window[0].city, tasks: 1 }].map((x) => ['profileOf', [x]]) },
    { name: 'suggestions', steps: [{}, { lowPower: true }, { arch: 'arm64', totalMB: 7900 }, { arch: 'arm64', totalMB: 9001 }, { arch: 'arm64', totalMB: 7900, platform: 'darwin' }, { arch: 'arm', totalMB: 9000 }, { softwareRenderer: true }, { totalMB: 2000 }, { totalMB: 4096 }, { totalMB: 4095 }, { cpus: 3 }, { cpus: 1, totalMB: 5632 }, { cards: [card('NVIDIA', 24576)], cpus: 32, totalMB: 65000 }, { cards: [card('NVIDIA', 24576)], cpus: 32, totalMB: 29999 }, { cards: [card('NVIDIA', 8192)] }, { cards: [card('NVIDIA', 6143), card('AMD', 4096)] },
      { cards: [card('AMD', 512)] }, { cards: [card('AMD', 4095)] }, { cards: [card('Intel', null)] }, { cards: [card('NVIDIA', null)] }, { cards: [card('Intel', null), card('AMD', 0), card('Intel', -5)] }, { cards: [card('Intel', null), card('AMD', 6144)] }, { cards: [card('AMD', 'lots')] }].map((x) => ['recommend', [{ ...pc, ...x }]]) },
    { name: 'agent tasks at once', steps: [['load'], ...[1, 8, 5].flatMap((n) => [['save', [n]], ['load']]), ...[0, 9, 2.5, '3', null, -1, [], true].map((n) => ['save', [n]]), ['@files'], ['@reopen'], ['load'],
      ...['{"tasks":40}', 'not json', '', ' '.repeat(1025), '{"tasks":3}' + ' '.repeat(1013), '{"tasks":3}' + ' '.repeat(1014), '\ufeff{"tasks":3}', '{"tasks":"3"}', '[]', 'null', '7', '{"tasks":4,"more":1}', '{"tasks":4.0}'].flatMap((text) => [['@write', [F, text]], ['load'], ['save', [2]], ['@files']]), ['@remove', [F]], ['load'], ['@write', [F + '/x', '']], ['load'], ['save', [2]]] },
  ],
};
