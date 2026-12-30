import { createRequire } from 'node:module';
const cinematic = createRequire(import.meta.url)('../../src/core/cinematic.js');
const F = cinematic.FILE, D = cinematic.DEFAULTS;
export default {
  open: (dir) => dir,
  call(dir, op, a) {
    if (op === 'load') return cinematic.load(dir);
    if (op === 'save') return cinematic.save(dir, a[0]);
    if (op === 'normalize' || op === 'merge') return cinematic[op](...a);
    throw Error('No such call ' + op);
  },
  cases: [
    { name: 'preferences and what they may hold', steps: [{}, null, [], 'x', 5, D, { opening: 'yes', musicVolume: 999, tutorialChapter: 999 }, { tutorialCompleted: true, tutorialChapter: 2 }, { opening: false, closing: false, tutorial: false, shortened: true, reducedMotion: true, narration: true, openingSeen: true, more: 1 }, { opening: 0, closing: null, shortened: 1 }, { subtitleSize: 'huge' }, { subtitleSize: 'large' }, { subtitleSize: 5 }, { orientationVersion: 0 }, { orientationVersion: 999 }, { orientationVersion: 1000 }, { orientationVersion: '2' }, { tutorialChapter: 8 }, { tutorialChapter: 9 }, { tutorialChapter: -1 }, { tutorialChapter: 2.5 },
      ...[0, 100, 101, -1, 50.5, '70', ' 70 ', '7e1', '0x10', '', 'loud', null, true, [], [30], [1, 2], {}].map((musicVolume) => ({ musicVolume }))].map((x) => ['normalize', [x]]) },
    { name: 'over an older choice', steps: [...[{ opening: false, shortened: true, musicVolume: 12, subtitleSize: 'small', orientationVersion: 4, tutorialChapter: 3, openingSeen: true }, { opening: 0, shortened: 'yes', tutorial: null, musicVolume: '12', subtitleSize: 'huge', orientationVersion: 1.5, tutorialCompleted: 1 }, null, 'x', []].flatMap((base) => [['normalize', [{}, base]], ['normalize', [{ opening: true, musicVolume: 'x', tutorialCompleted: false }, base]]]),
      ...[[{}, {}], [{ musicVolume: 10 }, { narration: true }], [{ tutorialCompleted: true }, { tutorialCompleted: false }], [{ tutorialCompleted: true }, { tutorialChapter: 2 }], [{ tutorialChapter: 4 }, { tutorialChapter: 99 }], [{ opening: false }, null], [null, { opening: false }], [{ musicVolume: 10 }, { musicVolume: 'x' }], [{ musicVolume: 10 }, 'x'], [{ musicVolume: 10 }, [1]]].map((x) => ['merge', x])] },
    { name: 'the saved file', steps: [['load'], ['@files'], ['save', [{ openingSeen: true, shortened: true, tutorialChapter: 3 }]], ['@files'], ['@reopen'], ['load'], ['save', [null]], ['@files'], ...['', '{', 'null', '[]', '{"opening":false}', '\ufeff{"opening":false}', '{"tutorialCompleted":true,"later":[1]}'].flatMap((text) => [['@write', [F, text]], ['load']]), ['@remove', [F]], ['load']] },
  ],
};
