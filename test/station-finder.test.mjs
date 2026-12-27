import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { keepGlobals } from './dom.mjs';
import { directory, matches, stationFinder } from '../src/ui/station-finder.mjs';
import { DESKTOP_APP_IDS } from '../src/ui/desktop-panel.mjs';
import { DISTRICTS } from '../src/ui/colony-map.mjs';

test('Station Finder searches live catalogs, prioritizes exact codes and never interprets a query as a command', () => {
  const entries = directory({ from: 'nexus', pins: ['memory'], crew: [
    { id: 'cmd', label: 'José', role: 'Reviewer', status: 'idle' },
  ] });
  const find = q => matches(entries, q, ['District:archive']);
  assert.deepEqual(find('>').map(e => e.id).sort(), [...DESKTOP_APP_IDS].sort());
  assert.equal(find('#').length, DISTRICTS.length);
  assert.equal(find('')[0].id, 'memory');
  assert.equal(find('')[1].key, 'District:archive');
  assert.equal(find('>CMD')[0].id, 'command');
  assert.equal(find('>display comfort')[0].id, 'settings');
  assert.equal(find('#04')[0].id, 'archive');
  assert.equal(find('#luminous book')[0].id, 'archive');
  assert.equal(find('@jose reviewer')[0].key, 'Crew:cmd');
  assert.equal(find('file:///tmp/hello').length, 0);
  assert.equal(find('@memory').length, 0);
  assert.equal(find('>__proto__').length, 0);
});

test('route previews use real rail legs, handle multiple entrances, and stay off mid-ride', () => {
  for (const d of DISTRICTS) {
    const entries = directory({ from: d.id });
    for (const e of entries.filter(e => e.stop)) {
      if (e.stop.id === d.id) assert.equal(e.plan, null);
      else {
        assert.equal(e.plan.from, d.id);
        assert.equal(e.plan.to, e.stop.id);
        assert.ok(e.plan.stops > 0);
      }
    }
    if (['midnight', 'hypernet'].includes(d.id)) assert.equal(matches(entries, '>case')[0].stop.id, d.id);
  }
  assert.ok(directory({ from: 'archive', riding: true }).every(e => !e.plan));
});

test('real app opens panels, inspects crew, prepares trips and clears local history across worlds', async t => {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const $ = id => document.getElementById(id);
  const dialog = $('finder-dialog'), input = $('finder-query'), list = $('finder-results');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  let world = 'one', update;
  const calls = [];
  window.mall = {
    onUpdate: fn => { update = fn; },
    call: async name => {
      calls.push(name);
      if (name === 'summary') return { worldId: world, projects: [{ id: 'p', label: 'Shop' }], receipts: [], jobs: [], events: [] };
      if (name === 'displayGet') return { prefs: { desktopPins: ['memory'] } };
      if (name === 'cinematicGet') return { opening: false };
      if (name === 'staffSummary') return { profiles: world === 'one' ?
        [{ id: 'kit', label: 'Kit <img>', role: 'Builder' }] : [], sessions: [] };
      throw Error(name);
    },
  };
  await import('../src/ui/app.mjs?finder');
  const key = (target, key, extra = {}) => target.dispatchEvent(Object.assign(
    new window.Event('keydown', { bubbles: true, cancelable: true }), { key, ...extra }));
  const type = value => { input.value = value; input.dispatchEvent(new window.Event('input')); };
  const open = () => $('finder-open').click();
  const first = () => list.firstElementChild.textContent;
  calls.length = 0;
  key(window, 'k', { ctrlKey: true });
  assert.match(first(), /Memory Archive.*Pinned/);
  type('#');
  key(input, 'ArrowUp');
  assert.equal(input.getAttribute('aria-activedescendant'), 'finder-option-11');
  assert.match($('panel').textContent, /^01 The Nexus/);
  type('#11');
  assert.match($('finder-preview').textContent, /Backrooms Sandbox/);
  $('finder-route').click();
  assert.equal(dialog.open, false);
  assert.equal($('ride-to').value, 'backrooms');
  assert.equal($('ride-arrive'), null);
  open();
  type('@kit');
  assert.equal(list.querySelector('img'), null);
  key(input, 'Enter');
  assert.match($('inspect').textContent, /Kit <img>/);
  open();
  type('no such station');
  key(input, 'Enter');
  assert.ok(dialog.open);
  assert.equal(list.children.length, 0);
  type('#08');
  list.firstElementChild.click();
  assert.match($('panel').textContent, /^08 Botanical District/);
  open();
  assert.match(list.textContent, /Recent/);
  $('finder-clear').click();
  assert.doesNotMatch(list.textContent, /Recent/);
  assert.deepEqual(calls, [], 'map, preview and inspect use existing data only');
  type('>MEM');
  key(input, 'Enter');
  assert.match($('panel').textContent, /^Memory Archive/);
  open();
  type('@kit');
  world = 'two';
  await update();
  assert.equal(dialog.open, false);
  assert.equal(list.textContent, '');
  open();
  assert.equal(input.value, '');
  assert.doesNotMatch(list.textContent, /Recent|Kit <img>/);
  dialog.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  assert.equal(dialog.open, false);
  assert.ok(!calls.some(name => /Set$|^run|Approve|Assign|Create/.test(name)));
});


test('mounted Finder renders at most 25 of 1,000 matches and all results remain reachable', t => {
  keepGlobals(t, 'window', 'document');
  const { window } = parseHTML(fs.readFileSync(new URL('../src/ui/index.html', import.meta.url), 'utf8'));
  Object.assign(globalThis, { window, document: window.document });
  const get = id => document.getElementById('finder-' + id);
  const dialog = get('dialog'), input = get('query'), list = get('results');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,String(v));
    return el;
  };
  let state = { world: 'one', from: 'nexus', crew: Array.from({ length: 1000 }, (_, i) => ({
    id: 'employee-' + i, label: i === 999 ? '夜間研究員' : 'Crew ' + i, role: 'Reviewer', status: 'idle',
  })) };
  const actions = [];
  const finder = stationFinder({ node, snapshot: () => state, navigate: (item,trip) => actions.push([item.key,trip]) });
  const key = (key, extra={}) => input.dispatchEvent(Object.assign(new window.Event('keydown',{bubbles:true,cancelable:true}),{key,...extra}));
  const type = value => { input.value=value; input.dispatchEvent(new window.Event('input')); };
  const active = () => document.getElementById(input.getAttribute('aria-activedescendant'));
  const check = (first, position, total=1000) => {
    assert.ok(list.children.length <= 25);
    assert.equal(Number(active().getAttribute('aria-posinset')),position);
    assert.equal(active().getAttribute('aria-selected'),'true');
    assert.equal(list.querySelectorAll('[aria-selected="true"]').length,1);
    assert.equal(active().parentNode,list);
    assert.equal(Number(list.firstElementChild.getAttribute('aria-posinset')),first);
    assert.ok([...list.children].every(el => Number(el.getAttribute('aria-setsize')) === total));
  };
  finder.open();
  type('@');
  check(1,1);
  assert.equal(get('count').textContent,'1000 matches · Showing 1–25 of 1000');
  assert.ok(get('previous').disabled);
  const firstPageRow=list.firstElementChild;
  const visited=[];
  for(let page=0;page<40;page++){
    check(page*25+1,page*25+1);
    visited.push(...[...list.children].map(el=>Number(el.getAttribute('aria-posinset'))));
    if(page<39)get('next').click();
  }
  assert.deepEqual(visited,Array.from({length:1000},(_,i)=>i+1));
  assert.ok(get('next').disabled);
  firstPageRow.click();
  assert.deepEqual(actions,[]);
  key('ArrowUp'); check(951,975);
  key('PageDown'); check(976,1000);
  key('ArrowDown'); check(1,1);
  key('ArrowUp'); check(976,1000);
  key('PageUp'); check(951,975);
  key('PageUp',{isComposing:true}); check(951,975);
  key('Home'); check(951,975); // native text caret keys are not intercepted
  // Preserve stable item identity when accepted same-world roster changes rank.
  const selectedLabel=active().querySelector('strong').textContent;
  const oldRow=active();
  state={...state,crew:[{id:'additional',label:'New crew',role:'Reviewer',status:'idle'},...state.crew]};
  finder.refresh();
  check(976,976,1001);
  assert.equal(active().querySelector('strong').textContent,selectedLabel);
  oldRow.click();
  assert.deepEqual(actions,[]);
  type('夜間');
  check(1,1,1);
  assert.equal(get('count').textContent,'1 match');
  assert.ok(get('previous').hidden && get('next').hidden);
  const oldJapanese=active();
  type('never a match');
  assert.equal(list.children.length,0);
  assert.equal(input.getAttribute('aria-activedescendant'),null);
  assert.equal(get('count').textContent,'0 matches');
  oldJapanese.click();
  assert.deepEqual(actions,[]);
  type('夜間'); key('Enter');
  assert.deepEqual(actions,[['Crew:employee-999',false]]);
  finder.open(); type('@'); key('ArrowUp');
  const oldWorldRow=active();
  state={...state,world:'two'};
  finder.refresh();
  assert.equal(dialog.open,false);
  assert.equal(list.children.length,0);
  finder.open(); type('@');
  oldWorldRow.click();
  assert.deepEqual(actions,[['Crew:employee-999',false]]);
  const pending=active();
  state={...state,world:'three'}; // no accepted refresh yet
  pending.click();
  assert.equal(dialog.open,false);
  assert.deepEqual(actions,[['Crew:employee-999',false]]);
});
