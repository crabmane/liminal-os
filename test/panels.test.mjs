import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { PANELS, DESKTOP_APP_IDS } from '../src/ui/panels.mjs';
import { directory, matches } from '../src/ui/station-finder.mjs';
import { expansionPanel } from '../src/ui/expansion-panel.mjs';

const require = createRequire(import.meta.url);
const app = fs.readFileSync(new URL('../src/ui/app.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('every panel app.mjs can draw or open is in the catalogue, and the catalogue has nothing more', () => {
  assert.match(app, /^const captions=panelCaptions;$/m, 'captions are not a second hand-kept list');
  const map = app.match(/const modules=\{([^}]*)\}/)[1];
  const drawn = new Set([...map.matchAll(/(\w+):\w+Panel/g)].map(m => m[1]));
  for (const [, id] of app.matchAll(/\bid===['"](\w+)['"]\)\{/g)) drawn.add(id);
  for (const [, id] of app.matchAll(/openPanel\('(\w+)'\)/g)) drawn.add(id);
  const listed = PANELS.map(p => p.id);
  assert.deepEqual([...drawn].filter(id => !listed.includes(id)), [], 'app.mjs has a panel the catalogue lacks');
  assert.deepEqual(listed.filter(id => !drawn.has(id)), [], 'the catalogue lists a panel app.mjs cannot draw');
  assert.equal(new Set(listed).size, listed.length);
  assert.equal(new Set(PANELS.map(p => p.code)).size, PANELS.length, 'short codes are unique');
});

test('typing any panel’s plain name into the Station Finder finds it first', () => {
  const entries = directory({ from: 'nexus' });
  for (const panel of PANELS) assert.equal(matches(entries, '>' + panel.label)[0]?.id, panel.id, panel.label);
  for (const word of ['treasury', 'planning', 'approvals', 'library', 'ledger', 'headquarters', 'academy', 'station board', 'city', 'models', 'campaigns', 'sales floor'])
    assert.ok(matches(entries, word).some(e => e.kind === 'App'), word);
});

test('captions keep their wording, and every desktop panel can be saved as a pin', () => {
  const caption = Object.fromEntries(PANELS.map(p => [p.id, p.caption]));
  assert.equal(caption.city, 'City Hall · the Infinite City');
  assert.equal(caption.station, 'Station Board · quests, focus, commands, activity, hours, notices');
  assert.equal(caption.case, 'Casebook · the missing Platform 13 (fiction)');
  assert.equal(caption.colony, 'Colony · simulation');
  assert.equal(caption.settings, 'Comfort and display');
  const display = require('../src/core/display.js');
  assert.deepEqual(display.DESKTOP_APP_IDS, DESKTOP_APP_IDS);
  for (const id of ['treasury', 'city', 'approvals']) assert.ok(DESKTOP_APP_IDS.includes(id), id);
  assert.deepEqual(display.normalize({ desktopPins: ['treasury', 'memory'] }).desktopPins, ['treasury', 'memory']);
});

test('the Time Machine page says how to restore without the app, and Maintenance leads there', () => {
  const read = (name) => fs.readFileSync(new URL('../src/ui/' + name, import.meta.url), 'utf8');
  assert.match(read('time-machine-panel.mjs'), /node scripts\/restore-backup\.js BACKUP_FOLDER_OR_FILE NEW_PROFILE_FOLDER/);
  assert.match(read('maintenance-panel.mjs'), /ctx\.open\('timemachine'\)/);
});

test('the expansion wing opened from the finder, with no gate entered, says where its way in is', async () => {
  const node = (tag, value) => ({ tag, value, children: [], append(...c) { this.children.push(...c); } });
  const out = await expansionPanel({ node, text: value => node('p', value) });
  assert.match(out.children[0].value, /open from a station’s gate/);
});
