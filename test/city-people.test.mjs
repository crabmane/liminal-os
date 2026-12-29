// M5 of the Infinite City: the app's agents as persistent characters. Where each one is and what
// it is doing comes from recorded state alone; idle looks idle; passers-by are labelled scenery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import * as city from '../src/core/city/index.mjs';
import { STRIDE } from '../src/ui/city/gl.mjs';
import { cityView } from '../src/ui/city/view.mjs';
import { cityPanel } from '../src/ui/city/panel.mjs';

const SEED = city.DEFAULT_SEED;
const named = city.directory(SEED);
const at = (id) => named.find((b) => b.id === id);
const AVATAR = { body: 'person', skin: '#c98e62', hair: 'short', hairColor: '#2b2118', outfit: '#1fa39a', accessory: 'headband' };
const ROSTER = Object.freeze([
  { id: 'a1', name: 'Mara', profession: 'Engineer', state: 'working', avatar: AVATAR },
  { id: 'a2', name: 'Ivo', profession: 'Oracle', state: 'idle', scripted: true, avatar: AVATAR },
  { id: 'a3', name: 'Tess', profession: 'Sentinel', state: 'approval', avatar: AVATAR },
  { id: 'a4', name: 'Bo', profession: 'Engineer', state: 'blocked', avatar: AVATAR },
  { id: 'a5', name: 'Rin', profession: 'Cartographer', state: 'working', suspended: true, avatar: { ...AVATAR, outfit: 'javascript:1' } },
]);
const STATE = Object.freeze({ agents: ROSTER, tasks: [{ agentId: 'a1', status: 'running', title: 'Build the\ngate' }, { agentId: 'a2', status: 'queued', title: 'Read up' }, { agentId: 'a4', status: 'done', title: 'Old' }], approvals: [], projects: [], departments: [], memories: 0 });

test('a pose is what was recorded: only a working state works, and the HR switch wins', () => {
  const pose = (state, extra = {}) => city.poseOf({ state, ...extra });
  for (const s of ['planning', 'working', 'tool', 'collaborating', 'testing']) assert.equal(pose(s), 'working', s);
  assert.equal(pose('approval'), 'waiting');
  for (const s of ['blocked', 'failed', 'dependencies']) assert.equal(pose(s), 'held', s);
  for (const s of ['idle', undefined, 'something-new', '']) assert.equal(pose(s), 'idle', String(s));
  assert.equal(pose('working', { suspended: true }), 'off_duty');
  assert.equal(pose('working', { suspended: 'yes' }), 'working', 'only a recorded true suspends');
});

test('every agent has one workplace and one seat, and keeps them when others are hired later', () => {
  const posts = city.staffing(ROSTER, named);
  assert.deepEqual([...posts.values()].map((p) => p.workId), ['technology.dev-studio', 'research.research-lab', 'technology.cybersecurity-hq', 'technology.dev-studio', 'agent.employee-offices']);
  assert.notEqual(posts.get('a1').seat, posts.get('a4').seat, 'two people never share a seat');
  for (const p of posts.values()) { const room = city.interior(at(p.workId)); assert.ok(p.seat !== null && p.seat < room.seats.length, p.agentId); }
  const more = [...ROSTER, ...Array.from({ length: 40 }, (_, i) => ({ id: 'n' + i, name: 'New ' + i, profession: 'Engineer', state: 'idle' }))];
  const later = city.staffing(more, named);
  for (const a of ROSTER) assert.deepEqual(later.get(a.id), posts.get(a.id), a.name + ' kept the same seat');
  const studio = [...later.values()].filter((p) => p.workId === 'technology.dev-studio'), seats = city.interior(at('technology.dev-studio')).seats.length;
  assert.equal(new Set(studio.filter((p) => p.seat !== null).map((p) => p.seat)).size, Math.min(seats, studio.length), 'every seat is used once');
  assert.equal(studio.filter((p) => p.seat === null).length, studio.length - seats, 'the rest have no seat and stand by the door');
  assert.deepEqual(city.staffing(ROSTER, named), posts, 'the same roster gives the same posts');
  assert.equal(city.staffing(null, named).size, 0);
  assert.equal(city.staffing([{ name: 'no id' }], named).size, 0);
});

test('people are where their recorded state puts them: at a seat when working, by a door when not', () => {
  const people = city.peopleOf(STATE, named), by = Object.fromEntries(people.map((p) => [p.name, p]));
  assert.deepEqual(people.map((p) => [p.name, p.pose]), [['Mara', 'working'], ['Ivo', 'idle'], ['Tess', 'waiting'], ['Bo', 'held'], ['Rin', 'off_duty']]);
  assert.deepEqual([by.Mara.place.space, by.Mara.place.buildingId, by.Mara.place.seated], ['room', 'technology.dev-studio', true]);
  assert.deepEqual([by.Bo.place.space, by.Bo.place.seated], ['room', false], 'a held agent is at its place and does not pretend to work');
  assert.equal(by.Ivo.place.space, 'street');
  assert.equal(by.Ivo.place.seated, false, 'an idle agent never sits at a desk');
  assert.equal(by.Tess.place.buildingId, 'technology.cybersecurity-hq');
  assert.deepEqual([by.Rin.place.space, by.Rin.place.buildingId], ['street', by.Rin.homeId], 'off duty is at home');
  assert.notEqual(by.Rin.homeId, undefined);
  // Words: the job is named only while it is being worked on, and a scripted agent says so.
  assert.equal(by.Mara.line, 'Mara, Engineer: working on “Build the gate”.');
  assert.equal(by.Ivo.line, 'Ivo, Oracle: idle (scripted, not AI).');
  assert.equal(by.Tess.line, 'Tess, Sentinel: waiting for you.');
  assert.equal(by.Rin.line, 'Rin, Cartographer: off duty.');
  assert.equal(by.Rin.look.top, '#6b7280', 'a colour that is not a colour is replaced');
  // Nobody stands inside a wall, in a doorway or inside somebody else.
  const outside = people.filter((p) => p.place.space === 'street');
  for (const p of outside) {
    const b = at(p.place.buildingId);
    assert.equal(p.place.x > b.x && p.place.x < b.x + b.w && p.place.z > b.z && p.place.z < b.z + b.d, false, p.name + ' is outside');
    assert.ok(Math.hypot(p.place.x - b.door[0], p.place.z - b.door[1]) > 1.2 && Math.hypot(p.place.x - b.door[0], p.place.z - b.door[1]) < 12, p.name + ' is near the door, not in it');
  }
  const crowd = city.peopleOf({ agents: Array.from({ length: 12 }, (_, i) => ({ id: 'c' + i, name: 'C' + i, profession: 'Oracle', state: 'idle' })), tasks: [] }, named).map((p) => p.place);
  for (let i = 0; i < crowd.length; i++) for (let j = i + 1; j < crowd.length; j++) assert.ok(Math.hypot(crowd[i].x - crowd[j].x, crowd[i].z - crowd[j].z) > 0.9, 'two idle agents do not overlap');
  const seated = city.peopleOf({ agents: [{ id: 's', name: 'S', profession: 'Engineer', state: 'working' }], tasks: [] }, named)[0], room = city.interior(at(seated.workId));
  assert.deepEqual([seated.place.x, seated.place.z], [room.seats[seated.seat].x, room.seats[seated.seat].z]);
  assert.deepEqual(city.employeesOf(people, 'technology.dev-studio'), ['a1', 'a4']);
  assert.deepEqual(city.peopleOf(null, named), []);
  assert.deepEqual(city.peopleOf({ agents: 'x' }, named), []);
});

test('passers-by are scenery from the seed: the same everywhere, on the walk, and never anybody real', () => {
  let total = 0;
  for (let cx = -4; cx <= 5; cx++) for (let cz = -4; cz <= 3; cz++) {
    const walkers = city.passersBy(SEED, cx, cz), block = city.chunk(SEED, cx, cz);
    assert.deepEqual(city.passersBy(SEED, cx, cz), walkers);
    assert.ok(walkers.length <= 2);
    total += walkers.length;
    for (const w of walkers) {
      assert.equal(w.scenery, true);
      assert.match(w.id, /^p_-?\d+_-?\d+_\d$/);
      assert.equal(Object.hasOwn(w, 'name') || Object.hasOwn(w, 'state'), false, 'a passer-by has no name and no state');
      for (const t of [0, 1.5, 17, 240, 3600]) {
        const p = city.passerAt(w, t);
        assert.ok(p.x >= cx * 64 && p.x <= cx * 64 + 64 && p.z >= cz * 64 && p.z <= cz * 64 + 64, 'stays in its block');
        assert.equal(block.buildings.some((b) => p.x > b.x && p.x < b.x + b.w && p.z > b.z && p.z < b.z + b.d), false, 'never walks through a building');
        assert.equal(block.props.some((k) => city.hits(k.part, k.x, k.z, k.rot, p.x, p.z, 0.3)), false, 'never walks through street furniture');
      }
      const a = city.passerAt(w, 10), b = city.passerAt(w, 10.1);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.3, 'walks, never jumps');
    }
  }
  assert.ok(total > 20);
  assert.notDeepEqual(city.passersBy('after-hours', 1, 0), city.passersBy(SEED, 1, 0));
  assert.match(city.PASSERBY_LABEL, /Scenery/);
});

function open3d(state = STATE) {
  const { document } = parseHTML('<!doctype html><html><body><section id="city-layer" hidden></section><div id="panel"></div></body></html>');
  const said = [], asked = [], moving = [];
  const saved = { format: city.FORMAT, seed: SEED, edits: city.emptyEdits(), revision: 1, canUndo: false, pluginTypes: [], counts: { placed: 0, changed: 0, removed: 0 } };
  const layer = document.getElementById('city-layer');
  let prefs = city.normalizePrefs({ passersBy: false });
  const call = async (name, arg) => {
    asked.push(name);
    if (name === 'cityPrefsGet') return prefs;
    if (name === 'cityPrefsSet') { prefs = city.mergePrefs(prefs, arg); return prefs; }
    if (name === 'harnessState') { if (!state) throw Error('No harness.'); return state; }
    if (name === 'serverRoom') return null;
    return saved;
  };
  const renderer = () => ({ stats: { instances: 0, width: 1, height: 1 }, upload: (mesh, data, n, l) => { if (l === 1) moving.push({ n, data: Array.from(data.subarray(0, n * STRIDE)) }); }, draw: () => true });
  const view = cityView({ layer, renderer, call, say: (m) => said.push(m), hasPanel: () => true, open: () => {}, finder: () => {}, room: () => {} });
  return { document, layer, view, said, asked, moving, call };
}
const FIGURE = 7, SEATED = 9, BADGE = 1;

test('the window draws each agent where it is, with its name and state, and reads nothing but recorded state', async () => {
  const ui = open3d();
  await ui.view.open(); ui.view.frame(0);
  await ui.view.readLive();
  assert.equal(ui.layer.dataset.people, '5');
  const labels = () => [...ui.layer.querySelectorAll('.city-label')].filter((n) => !n.hidden).map((n) => n.textContent);
  // Ivo is idle, on the street by the Research Laboratory: a standing figure with no status light.
  assert.equal(ui.view.goToPerson('a2'), true); ui.view.frame(200); ui.view.frame(400);
  assert.equal(ui.said.at(-1), 'Ivo, Oracle: idle (scripted, not AI). By the door of AI Research Laboratory.');
  assert.equal(ui.moving.at(-1).n, FIGURE, 'one standing figure, no light for an idle agent');
  assert.ok(labels().includes('Ivo · idle'));
  // Tess is waiting for the owner: a figure by the door and an amber light.
  ui.view.goToPerson('a3'); ui.view.frame(600); ui.view.frame(800);
  assert.ok(labels().includes('Tess · waiting for you'));
  assert.ok(ui.moving.at(-1).n >= FIGURE + BADGE);
  // Inside the studio: Mara sits and works, Bo stands held. Nobody else is drawn in the room.
  ui.view.enter(at('technology.dev-studio')); ui.view.frame(1000); ui.view.frame(1200);
  assert.equal(ui.moving.at(-1).n, SEATED + BADGE + FIGURE + BADGE);
  assert.deepEqual(labels().sort(), ['Bo · held', 'Mara · working']);
  ui.view.leave(true);
  // The card and the record name who works here.
  ui.view.card.show(at('technology.dev-studio'));
  assert.equal(ui.layer.querySelector('.city-card-staff').textContent, 'Works here: Mara (working), Bo (held).');
  ui.view.card.show(at('central.city-hall'));
  assert.equal(ui.layer.querySelector('.city-card-staff').hidden, true);
  assert.deepEqual(ui.view.record(at('technology.dev-studio')).employees, ['a1', 'a4']);
  assert.deepEqual(ui.view.record(at('research.research-lab')).employees, ['a2']);
  // What the city asked the app for: saved city, view choices and recorded state. No model, no task, no write.
  assert.deepEqual([...new Set(ui.asked)].sort(), ['cityPrefsGet', 'cityState', 'harnessState', 'modelFit', 'serverRoom']);
});

test('with nobody on staff the city has no people of its own, and passers-by can be switched off', async () => {
  const ui = open3d({ agents: [], tasks: [] });
  await ui.view.open(); ui.view.frame(0);
  await ui.view.readLive();
  assert.equal(ui.layer.dataset.people, '0');
  ui.view.frame(200);
  assert.equal(ui.moving.at(-1).n, 0, 'first person, nobody on staff, passers-by off: nothing moves');
  await ui.view.setPrefs({ passersBy: true, reactions: false }); // the plain walkers; the folk who react are in city-folk.test.mjs
  ui.view.goTo(at('central.admin-tower'));
  let seen = 0;
  for (let t = 400; t <= 2000; t += 200) { ui.view.frame(t); seen = Math.max(seen, ui.moving.at(-1).n); }
  assert.ok(seen > 0 && seen % FIGURE === 0, 'only whole grey figures: ' + seen);
  assert.equal([...ui.layer.querySelectorAll('.city-label')].some((n) => !n.hidden && n.dataset.state === 'agent'), false, 'a passer-by has no name sign');
  // Reduced motion: they are drawn standing still.
  ui.document.documentElement.dataset.motion = 'reduce';
  ui.view.frame(2200); const a = ui.moving.at(-1).data.slice(0, 3);
  ui.view.frame(4200); const b = ui.moving.at(-1).data.slice(0, 3);
  assert.deepEqual(a, b);
});

test('City Hall lists the people: who, what is recorded, where, and a way there', async () => {
  const ui = open3d();
  await ui.view.open(); ui.view.frame(0);
  const node = (tag, text, attrs = {}) => { const n = ui.document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) n.setAttribute(k, v); return n; };
  const button = (label, run) => { const b = node('button', label); b.addEventListener('click', run); return b; };
  const row = (...kids) => { const d = node('div'); d.append(...kids); return d; };
  const box = (...kids) => { const d = node('section'); d.append(...kids); return d; };
  const panel = await cityPanel({ call: ui.call, act: (f) => f(), say: (m) => ui.said.push(m), node, button, row, text: (t) => node('p', t), box, openApp: () => {}, city: ui.view, hasPanel: () => true, finder: () => {}, goRoom: () => {} });
  const rows = [...panel.querySelectorAll('.city-staff li')];
  assert.deepEqual(rows.map((li) => [li.dataset.agent, li.dataset.pose]), [['a1', 'working'], ['a2', 'idle'], ['a3', 'waiting'], ['a4', 'held'], ['a5', 'off_duty']]);
  assert.equal(rows[0].querySelector('span').textContent, ' · Engineer: working on “Build the gate”. Inside Software Development Studio.');
  assert.equal(rows[1].querySelector('span').textContent, ' · Oracle: idle (scripted, not AI). By the door of AI Research Laboratory.');
  rows[2].querySelector('button').click();
  await new Promise((r) => setTimeout(r, 0));
  ui.view.frame(300); ui.view.frame(500);
  assert.equal(ui.layer.dataset.near, 'technology.cybersecurity-hq');
  const empty = open3d({ agents: [], tasks: [] });
  await empty.view.open();
  const none = await cityPanel({ call: empty.call, act: (f) => f(), say: () => {}, node, button, row, text: (t) => node('p', t), box, openApp: () => {}, city: empty.view, hasPanel: () => true, finder: () => {}, goRoom: () => {} });
  assert.equal(none.querySelectorAll('.city-staff li').length, 0);
  assert.match(none.textContent, /No agent is on staff in this world/);
});
