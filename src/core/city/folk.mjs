// Street folk: the passers-by of people.mjs with company, and with eyes. They stroll, sit, chat,
// jog, play music and walk a dog among the pigeons, and they react: to the walker (a glance, a step aside,
// a wave, a word), to rain and the hour, to one another, and to what the record says was finished.
// All of it is scenery. Nobody here is real, an agent or an AI: every line is written below, picked
// by the same small rules every time, and nothing here reads, saves or starts anything.
import { hashText, mix, rng } from './rng.mjs';
import { CHUNK, ROAD } from './districts.mjs';
import { hits } from './kit.mjs';
import { passersBy } from './people.mjs';

export const FOLK_NOTE = 'Passers-by are scenery: nobody real, and every line they say was written in advance.';
export const FOLK_ROLES = Object.freeze({ walker: 'the passer-by', friend: 'the passer-by', jogger: 'the jogger', dog: 'the dog walker', stroller: 'the stroller', busker: 'the busker', listener: 'the listener', chatter: 'the neighbour', sitter: 'the one on the bench' });
// Muted street clothes. An agent is told apart by its name sign and its light, which no passer-by has.
export const WARDROBE = Object.freeze({
  tops: ['#7d5a50', '#4f6272', '#6b705c', '#8d7b68', '#5c5470', '#9a6b4f', '#3f5e5a', '#a08c5b', '#6d6875', '#40516b', '#8a4f4d', '#b0a08a'],
  bottoms: ['#2f3440', '#3b3a36', '#4a4238', '#26323a', '#55504a', '#39304a'],
  skin: ['#f0d2b6', '#dcb08c', '#c08a62', '#96643f', '#6f4a30', '#4d3324'],
  hair: ['#1f1a17', '#3a2a1e', '#6b4a2b', '#a37b48', '#8b8680', '#5a2e22'],
  hats: ['none', 'none', 'none', 'none', 'none', 'cap', 'beanie', 'brim'],
});
const TAU = Math.PI * 2;
const wrap = (a) => { const t = (a + Math.PI) % TAU; return (t < 0 ? t + TAU : t) - Math.PI; };
const facing = (dx, dz) => Math.atan2(dx, -dz); // the yaw that looks along (dx, dz)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (from, to, k) => from + (to - from) * Math.min(1, k);
const local = (v) => ((v % CHUNK) + CHUNK) % CHUNK;
export const onRoad = (x, z) => local(x) < ROAD - 0.1 || local(z) < ROAD - 0.1;

// The part of the day an hour is in, as far as the streets are concerned: who is out changes with it.
export const partOfDay = (hours) => [5, 7, 8, 10, 16.5, 21, 23].filter((h) => hours >= h).length;
// How many people are out at an hour, against the middle of the day.
export function outAt(hours) {
  const h = ((hours % 24) + 24) % 24;
  return h < 5 ? 0.25 : h < 7 ? 0.5 : h < 21 ? 1 : h < 23 ? 0.65 : 0.4;
}

// ---- who is out in a block -----------------------------------------------------------------------------
const lengthOf = (route) => { let n = 0; for (let i = 1; i < route.length; i++) n += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]); return n; };
// Where someone is after s metres of a way walked there and back: { x, z, yaw }.
export function onRoute(route, metres, s) {
  const span = 2 * metres, t = ((s % span) + span) % span, there = t < metres;
  let left = there ? t : span - t;
  for (let i = 1; i < route.length; i++) {
    const [ax, az] = route[i - 1], [bx, bz] = route[i], d = Math.hypot(bx - ax, bz - az);
    if (left <= d || i === route.length - 1) { const k = d ? Math.min(1, left / d) : 0; return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, yaw: there ? facing(bx - ax, bz - az) : facing(ax - bx, az - bz) }; }
    left -= d;
  }
  return { x: route[0][0], z: route[0][1], yaw: 0 };
}
// Who is out in a block and which birds are down in it: { people, flocks }, from the seed, the
// block as it stands now (an owner's bench is sat on, an owner's wall is not walked through), how
// lively the owner wants the streets and the hour. Each place in the list draws its own numbers, so
// an hour that sends one person home changes nobody else.
export function folkOf(seed, block, { density = 1, hours = 12 } = {}) {
  const { cx, cz } = block, x0 = cx * CHUNK, z0 = cz * CHUNK, base = mix(hashText(seed + ':folk'), cx, cz), out = outAt(hours), people = [], flocks = [];
  const slot = (n) => rng(mix(base, n));
  const chance = (r, percent) => r() % 100 < Math.min(97, percent * density * out);
  const clear = (x, z, r = 0.3) => !block.buildings.some((b) => x + r > b.x && x - r < b.x + b.w && z + r > b.z && z - r < b.z + b.d) && !block.props.some((p) => hits(p.part, p.x, p.z, p.rot, x, z, r));
  const inBlock = (x, z) => x > x0 + ROAD + 0.4 && x < x0 + CHUNK && z > z0 + ROAD + 0.4 && z < z0 + CHUNK;
  const clearWay = (route) => { const n = lengthOf(route); for (let s = 0; s <= n; s += 0.8) { const p = onRoute(route, n || 1, s); if (!clear(p.x, p.z)) return false; } return true; };
  const add = (id, role, n, more) => {
    const r = slot(1000 + n), pick = (list) => list[r() % list.length];
    const person = { id, role, scenery: true, look: { top: pick(WARDROBE.tops), bottom: pick(WARDROBE.bottoms), skin: pick(WARDROBE.skin), hair: pick(WARDROBE.hair), hat: pick(WARDROBE.hats) },
      warm: r() % 100, umbrella: r() % 3 !== 0, torch: r() % 3 === 0, turn: r() % 997, height: 0.93 + (r() % 13) / 100, pace: 1.1, phase: r() % 1000, ...more };
    if (person.route) person.metres = lengthOf(person.route);
    people.push(person);
    return person;
  };
  // The usual walkers stay who and where they always were; some have a friend beside them.
  passersBy(seed, cx, cz, density).forEach((w, i) => {
    const route = w.along === 'x' ? [[w.from, w.fixed], [w.to, w.fixed]] : [[w.fixed, w.from], [w.fixed, w.to]];
    if (!clearWay(route)) return;
    const lead = add(w.id, 'walker', i, { route, pace: w.speed, phase: w.phase }), r = slot(10 + i);
    if (chance(r, 35)) add(`f_${cx}_${cz}_w${i}`, 'friend', 20 + i, { route, pace: w.speed, phase: w.phase, beside: lead.id, lane: w.along === 'x' ? [0, -0.85] : [-0.85, 0] });
  });
  const far = CHUNK - 1.2, bend = [[x0 + ROAD + 3, z0 + far], [x0 + far, z0 + far], [x0 + far, z0 + ROAD + 3]], open = block.pattern === 'park' || block.pattern === 'plaza', plaza = block.pattern === 'plaza';
  const corner = clearWay(bend);
  { const r = slot(40), keen = (hours >= 5.5 && hours < 10) || (hours >= 16.5 && hours < 21); if (corner && chance(r, keen ? 24 : 6)) add(`f_${cx}_${cz}_j`, 'jogger', 40, { route: bend, pace: 2.7 + (r() % 5) / 10, umbrella: false }); }
  { const r = slot(41); if (corner && chance(r, open || block.zone === 'suburb' || block.zone === 'housing' ? 34 : 14)) add(`f_${cx}_${cz}_d`, 'dog', 41, { route: bend, pace: 1 + (r() % 3) / 10, coat: ['#6b4a2b', '#2b2723', '#c9b18a', '#8a8078'][r() % 4] }); }
  // Nobody stands where others walk: the ways of this block at its liveliest, whatever the hour and the setting.
  const ways = [...passersBy(seed, cx, cz, 2).map((w) => (w.along === 'x' ? [[w.from, w.fixed], [w.to, w.fixed]] : [[w.fixed, w.from], [w.fixed, w.to]])), bend];
  const offWay = (x, z, list = ways, room = 1) => list.every((way) => way.every((p, i) => { if (!i) return true; const [ax, az] = way[i - 1], dx = p[0] - ax, dz = p[1] - az, k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(ax + dx * k - x, az + dz * k - z) > room; }));
  // Two neighbours by a door that is not an agent's workplace, on the side of it where they are in nobody's way.
  { const r = slot(42), doors = block.buildings.filter((b) => b.origin === 'generated');
    if (doors.length && chance(r, 45)) {
      const b = doors[r() % doors.length], [ox, oz] = b.rot === 0 ? [0, 1] : b.rot === 2 ? [0, -1] : b.rot === 1 ? [-1, 0] : [1, 0], first = r() % 2 ? 1 : -1;
      for (const side of [first, -first]) {
      const mx = b.door[0] + ox * 1.9 + oz * side * 3.4, mz = b.door[1] + oz * 1.9 + ox * side * 3.4, spots = [[mx + oz * 0.6, mz + ox * 0.6], [mx - oz * 0.6, mz - ox * 0.6]];
      if (!spots.every(([x, z]) => inBlock(x, z) && clear(x, z) && offWay(x, z))) continue;
      spots.forEach(([x, z], i) => { const [tx, tz] = spots[1 - i]; add(`f_${cx}_${cz}_c${i}`, 'chatter', 42 + i, { at: [x, z], yaw: facing(tx - x, tz - z), beside: i ? `f_${cx}_${cz}_c0` : null, mate: `f_${cx}_${cz}_c${1 - i}` }); });
      break;
      }
    } }
  // Benches are sat on.
  block.props.filter((p) => p.part === 'bench').slice(0, 6).forEach((p, i) => {
    const r = slot(60 + i), q = ((p.rot % 4) + 4) % 4, [fx, fz] = q === 0 ? [0, 1] : q === 1 ? [-1, 0] : q === 2 ? [0, -1] : [1, 0], side = r() % 2 ? 0.58 : -0.58, two = r() % 100 < 40;
    if (!chance(r, 52)) return;
    for (const [k, o] of (two ? [side, -side] : [side]).entries()) add(`f_${cx}_${cz}_b${i}${k}`, 'sitter', 60 + i * 2 + k, { at: [p.x + fz * o + fx * 0.04, p.z - fx * o + fz * 0.04], yaw: facing(fx, fz), sits: true, mate: two ? `f_${cx}_${cz}_b${i}${1 - k}` : null, beside: two && k ? `f_${cx}_${cz}_b${i}0` : null });
  });
  if (open) {
    const mx = x0 + 36, mz = z0 + 36;
    const round = (first, radius, room) => { for (let k = 0; k < 16; k++) { const a = first + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.4, x = mx + Math.cos(a) * radius, z = mz + Math.sin(a) * radius; if (inBlock(x, z) && clear(x, z, room)) return [x, z]; } return null; };
    // A busker with a few people listening, by day and in the evening.
    // stage is where they stand at the liveliest: no stroller's way leads through it, at any hour.
    const stage = [];
    { const r = slot(80), spot = round(1.05, 9, 0.9);
      if (spot) { const [x, z] = spot, yaw = facing(x - mx, z - mz); stage.push(spot); for (let i = 0; i < 4; i++) { const a = yaw + (i % 2 ? 0.55 : -0.5) * (1 + (i >> 1) * 0.7), d = 2.7 + (i % 3) * 0.5; stage.push([x + Math.sin(a) * d, z - Math.cos(a) * d]); } }
      if (spot && hours >= 8 && hours < 23 && (plaza ? density >= 1 || r() % 2 : chance(r, 40))) {
        const [x, z] = spot, yaw = facing(x - mx, z - mz), id = `f_${cx}_${cz}_m`;
        add(id, 'busker', 80, { at: spot, yaw });
        for (let i = 0; i < Math.round(2 * density); i++) { const [lx, lz] = stage[i + 1]; if (inBlock(lx, lz) && clear(lx, lz)) add(`f_${cx}_${cz}_l${i}`, 'listener', 81 + i, { at: [lx, lz], yaw: facing(x - lx, z - lz), hears: id }); }
      } }
    // Strollers who cross the open ground from one free spot to another.
    for (let i = 0; i < Math.round((plaza ? 4 : 3) * density); i++) {
      const r = slot(90 + i);
      if (!chance(r, 80)) continue;
      for (let k = 0; k < 10; k++) {
        const p = () => [x0 + 11 + r() % 50, z0 + 11 + r() % 50], a = p(), b = p();
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 16 || !clearWay([a, b]) || !stage.every(([x, z]) => offWay(x, z, [[a, b]], 0.9))) continue;
        add(`f_${cx}_${cz}_s${i}`, 'stroller', 90 + i, { route: [a, b], pace: 0.9 + (r() % 5) / 10 });
        break;
      }
    }
    // Pigeons.
    { const r = slot(120), spot = round(2.02, 9.4, 1.1); if (spot && (plaza || r() % 100 < 65) && hours >= 5 && hours < 21) flocks.push({ id: `b_${cx}_${cz}`, x: spot[0], z: spot[1], count: 7 + r() % 5, turn: r() % 997 }); }
  }
  return { people, flocks };
}

// ---- what they say -------------------------------------------------------------------------------------
// Written lines, nothing else. A line in {braces} takes a fact the view knows: the nearest station
// and where it lies, a place that is waiting for the owner, the name of the district.
export const LINES = Object.freeze({
  early: ['Morning.', 'You are up early.', 'Morning. Not quite light yet.'],
  morning: ['Morning.', 'Good morning.', 'Morning. Off somewhere?'],
  day: ['Hello there.', 'Afternoon.', 'Oh, hello.', 'Nice to see a face I know.'],
  evening: ['Evening.', 'Good evening to you.', 'Evening. Mind the kerb.'],
  night: ['Late one?', 'Cannot sleep either?', 'Evening. Or morning. One of them.'],
  rain: ['Lovely weather, for a fish.', 'It always rains sideways here.', 'Wet enough for you?'],
  umbrella: ['I knew I would need this umbrella.', 'There is room for one more under here.'],
  snow: ['Look at it come down.', 'It has gone quiet, has it not?', 'Mind your step, it is slippery.'],
  fog: ['I nearly walked into you.', 'Is that you? I cannot see a thing.', 'The towers have gone again.'],
  begins: ['Here it comes.', 'Oh, not again.', 'Was that a drop?', 'And I left the washing out.'],
  startled: ['Whoa!', 'Careful!', 'Mind out!', 'Hey, easy!'],
  cross: ['Slow down, would you?', 'You nearly had me over.', 'This is a pavement, not a race track.'],
  followed: ['Are you following me?', 'Can I help you?', 'You again, right behind me.'],
  way: ['{station} station is {way}.', 'If you want the train, {station} is {way}.', 'Lost? {station} station is {way}.'],
  waiting: ['There is a light on at {waiting}. Somebody there is waiting for the owner.', 'They are waiting for the owner over at {waiting}.'],
  place: ['I like {place} best at this hour.', 'You get used to {place}. Then you miss it.', 'They say {place} never quite closes.', 'I only came to {place} for the bread.'],
  walker: ['I take the long way round on purpose.', 'I count the windows. Never the same number twice.', 'One more lap and then home.', 'My feet know the way. I just come along.'],
  jogger: ['Cannot stop! Well. I stopped.', 'Two more blocks. I said that two blocks ago.', 'Keep moving, that is the trick.'],
  dog: ['He likes you. He does not like everybody.', 'He picks the way, I hold the lead.', 'Say hello, boy.'],
  busker: ['Any requests? I know four songs.', 'This one has no ending yet.', 'The echo here does half the work.'],
  listener: ['Shh. This is the good part.', 'I came for the bus. That was three songs ago.', 'Same song as yesterday. Better today.'],
  chatter: ['We were just talking about the rain.', 'Do not mind us.', 'We always end up at this door.'],
  sitter: ['Room for one more here.', 'I have been watching the windows. They keep their own hours.', 'Best seat in the city.', 'I am not waiting. I am sitting.'],
  bye: ['Well, I must be getting on.', 'Take care of yourself.', 'See you around the block.', 'Right. Onwards.'],
  brief: ['Mm-hm.', 'Still here, are you?', 'Bye now.', 'We have talked, you know.'],
  finished: ['Something was just finished at {name}.', 'Hear that? They finished something at {name}.'],
  chats: ['Did you hear the lift last night?|I thought that was you.', 'You are late.|The clock is early.', 'Same time tomorrow?|Same time tomorrow.', 'Is that a new sign?|It was always there.', 'How is the garden?|Winning.', 'I dreamed about this street.|Was it longer?', 'Coffee?|After this block.', 'You changed your hair.|You changed your street.'],
  tune: ['\u266a', '\u266b \u266a', '\u266a \u266a'],
});
// What somebody may say in greeting: an umbrella is spoken of only by who carries one.
const hellos = (p, f) => { const k = greeting(f); return k === 'rain' && p.umbrella ? [...LINES.rain, ...LINES.umbrella] : LINES[k]; };
const fill = (line, facts) => line.replace(/\{(\w+)\}/g, (_, k) => facts[k] ?? '');
const greeting = (f) => (f.hours >= 5 && f.hours < 7 && f.fall !== 'rain' && f.fall !== 'snow' && f.kind !== 'fog' ? 'early' : f.fall === 'rain' ? 'rain' : f.fall === 'snow' ? 'snow' : f.kind === 'fog' ? 'fog' : f.hours < 5 || f.hours >= 22 ? 'night' : f.hours < 12 ? 'morning' : f.hours < 18 ? 'day' : 'evening');
// The way from one point to another in words a passer-by would use.
export function wayWords(dx, dz) {
  const blocks = Math.round(Math.hypot(dx, dz) / CHUNK), side = Math.abs(dx) > 2.4 * Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : Math.abs(dz) > 2.4 * Math.abs(dx) ? (dz > 0 ? 'south' : 'north') : (dz > 0 ? 'south' : 'north') + (dx > 0 ? '-east' : '-west');
  return blocks < 1 ? 'right here, just ' + side : blocks === 1 ? 'a block ' + side : blocks + ' blocks ' + side;
}

// ---- how they behave -----------------------------------------------------------------------------------
export const GREET_REACH = 2.2; // metres: how near the walker stands to say hello
const SPRINT = 6.5, ROOM = 0.95; // a walker faster than this is running; how far aside is far enough
// The crowd near the walker. visit() brings in the blocks around it, step() moves everybody by dt
// seconds. The world it is told about each step:
//   { px, pz, pyaw, vx, vz, there, still }   the walker: place, heading, metres a second, whether it
//                                            is out on the street, and for how long it has stood still
//   { fall, kind, hours, facts }             the sky and the hour, and the facts lines may use
//   { solid(x, z, r), news, calm }           what stands in the way; what the record says was just
//                                            finished ([{ id, x, z, name }]); reduced motion: nobody moves
export function createCrowd() {
  const folk = new Map(), flocks = new Map(), blocks = new Map();
  let clock = 0, wing = 0, nextHello = 1.5, count = 0, raining = null, quiet = false; // wing is the time of whatever moves by itself (birds, a strumming hand, a tail): it stands still when nobody moves; quiet says that nobody does
  const pick = (a, list) => list[mix(hashText(a.id), a.p.turn, a.said++) % list.length];
  const say = (a, text, seconds = 3.4) => { a.say = text; a.sayUntil = clock + seconds; a.told = ++count; return text; };
  const act = (a, what, seconds) => { if (quiet) return; a.act = what; a.actAt = clock; a.actUntil = clock + seconds; };
  const free = (a) => a.mode === 'go';
  function born(p, seconds, wet) {
    const s = p.route ? (seconds * p.pace + p.phase) % (2 * p.metres) : 0, at = p.route ? onRoute(p.route, p.metres, s) : { x: p.at[0], z: p.at[1], yaw: p.yaw };
    const x = at.x + (p.lane?.[0] ?? 0), z = at.z + (p.lane?.[1] ?? 0);
    return { id: p.id, p, s, x, z, yaw: at.yaw, head: 0, ox: 0, oz: 0, tx: 0, tz: 0, hold: 0, v: p.route ? p.pace : 0, mx: 0, mz: 0, stride: 0, act: '', actAt: 0, actUntil: 0, mode: 'go', until: 0, look: null,
      met: 0, said: 0, greeted: false, calm: 0, fright: -99, tail: 0, chatAt: 6 + p.turn % 14, umbrella: wet && p.umbrella ? 1 : 0, wetAt: 0, news: null, knows: new Set(), heard: -99, say: '', sayUntil: 0, told: 0, away: Infinity,
      dog: p.role === 'dog' ? { x: x + 0.7, z: z + 0.4, yaw: at.yaw, stride: 0, sits: false } : null };
  }
  const drop = (made) => { for (const p of made.people) folk.delete(p.id); for (const f of made.flocks) flocks.delete(f.id); };
  // The walker's company changes with its place: blocks that came near bring their people, blocks left behind take theirs along.
  // stamp says for which part of the day they were made: when it has passed, a block's people change
  // over, but never while one of them is near enough to be seen going.
  // edition says which saved city they were made for: after a change every block is looked at again, and
  // whoever is the same person in the same place stays as they are.
  function visit(near, make, seconds, wet, stamp = '', edition = 0) {
    const keep = new Set();
    for (const b of near) {
      const key = b.cx + ',' + b.cz, old = blocks.get(key); keep.add(key);
      if (old && old.edition === edition && (old.stamp === stamp || old.people.some((p) => (folk.get(p.id)?.away ?? Infinity) < 50))) continue;
      const made = { ...make(b), stamp, edition }; blocks.set(key, made);
      if (old && old.edition !== edition) { const was = new Map([...old.people, ...old.flocks].map((x) => [x.id, JSON.stringify(x)])); for (const x of [...made.people, ...made.flocks]) if (was.has(x.id) && was.get(x.id) !== JSON.stringify(x)) { folk.delete(x.id); flocks.delete(x.id); } }
      if (old) { const stay = new Set([...made.people, ...made.flocks].map((x) => x.id)); drop({ people: old.people.filter((p) => !stay.has(p.id)), flocks: old.flocks.filter((f) => !stay.has(f.id)) }); } // whoever is out at both hours goes on walking
      for (const p of made.people) if (!folk.has(p.id)) folk.set(p.id, born(p, seconds, wet));
      for (const f of made.flocks) if (!flocks.has(f.id)) flocks.set(f.id, { ...f, state: 'down', at: 0, until: 0, dir: f.turn % 2 ? 1 : -1 });
    }
    for (const [key, made] of blocks) if (!keep.has(key)) { drop(made); blocks.delete(key); }
  }
  const stop = (a, mode, seconds, look) => { a.mode = mode; a.until = clock + seconds; a.look = look; };
  function go(a) { a.mode = 'go'; a.look = null; const m = a.mate ? folk.get(a.mate) : null; a.mate = null; if (m?.mate === a.id) go(m); }
  function step(dt, w) {
    clock += dt; quiet = !!w.calm;
    if (quiet) { for (const a of folk.values()) { a.v = 0; a.act = ''; a.umbrella = w.fall === 'rain' && a.p.umbrella ? 1 : 0; a.away = Math.hypot(w.px - a.x, w.pz - a.z); if (clock >= a.sayUntil) a.say = ''; } for (const f of flocks.values()) f.state = 'down'; raining = w.fall === 'rain'; return; }
    wing += dt;
    const speed = w.there ? Math.hypot(w.vx, w.vz) : 0, running = speed > SPRINT, list = [...folk.values()], wet = w.fall === 'rain', starts = wet && raining === false;
    if (wet !== raining) { for (const a of list) a.wetAt = raining === null ? clock : clock + (a.p.turn % 50) / 10; raining = wet; }
    const open = (x, z, r = 0.28) => !w.solid(x, z, r) && !(onRoad(x, z) && !w.paved?.(x, z));
    meet(list, w);
    for (const a of list) {
      const p = a.p, dx = w.px - a.x, dz = w.pz - a.z, d = Math.hypot(dx, dz), seen = w.there && d < 14, toWalker = facing(dx, dz), side = wrap(toWalker - a.yaw), lead = p.beside && p.role === 'friend' ? folk.get(p.beside) : null;
      a.away = w.there ? d : Infinity;
      if (clock >= a.sayUntil) a.say = '';
      if (a.act && clock >= a.actUntil) a.act = '';
      if (!free(a) && clock >= a.until) go(a);
      if (a.mode === 'heed' && (!w.there || d > 4.6)) go(a);
      // ---- the walker
      let gaze = null;
      if (seen) {
        // How close the two will pass, if both go on as they do now.
        const qx = -dx, qz = -dz, ux = a.mx - w.vx, uz = a.mz - w.vz, uu = ux * ux + uz * uz, when = uu > 0.04 ? -(qx * ux + qz * uz) / uu : -1;
        let cx = qx + ux * when, cz = qz + uz * when, miss = Math.hypot(cx, cz);
        if (!p.sits && when > 0 && when < 1.5 && miss < ROOM && d < 9) {
          if (miss < 0.08) { const k = p.turn % 2 ? 1 : -1, n = Math.sqrt(uu); cx = -uz / n * k; cz = ux / n * k; miss = 1; a.tx = a.ox + cx * ROOM; a.tz = a.oz + cz * ROOM; } else { a.tx = a.ox + cx / miss * (ROOM - miss); a.tz = a.oz + cz / miss * (ROOM - miss); }
          a.hold = clock + 0.9;
        } else if (!p.sits && d < 0.62 && d > 0.01) { a.tx = a.ox - dx / d * (0.7 - d); a.tz = a.oz - dz / d * (0.7 - d); a.hold = clock + 0.7; }
        if (running && when > 0 && when < 0.9 && miss < 1.25 && clock - a.fright > 4) {
          a.fright = clock; a.greeted = true; act(a, 'startle', 0.9); say(a, pick(a, LINES.startled), 1.8);
          const who = lead ?? a; // friends stop together
          if (!free(who)) go(who);
          if (a.dog) a.dog.bark = clock;
          stop(who, 'glare', p.role === 'jogger' ? 0.5 : 1.9, null);
        }
        const curious = 4 + p.warm / 20;
        if (d < curious && Math.abs(side) < 2.1) gaze = side;
        // The walker's look is on them, and theirs on the walker: some wave, some say hello.
        if (free(a) && !a.greeted && p.warm < 62 && d > 1.3 && d < 6.5 && Math.abs(side) < 1.3 && Math.abs(wrap(facing(-dx, -dz) - w.pyaw)) < 0.7 && clock >= nextHello) {
          a.greeted = true; nextHello = clock + 5; act(a, 'wave', 1.7);
          if (p.warm < 38 || p.role === 'busker') say(a, pick(a, hellos(p, w)));
        }
        // Somebody who stands in their way gets their attention, for a while.
        if (p.route && !lead && p.role !== 'jogger' && free(a) && w.still > 0.5 && d < 2.4 && Math.abs(side) < 1.7 && clock >= a.calm) {
          a.calm = clock + 30; stop(a, 'heed', 7, null);
          if (!a.greeted) { a.greeted = true; say(a, pick(a, hellos(p, w))); }
        }
        // Walked behind for a while, they turn round.
        a.tail = p.route && !running && d < 4.5 && Math.abs(side) > 2 && a.v > 0.3 ? a.tail + dt : Math.max(0, a.tail - dt * 2);
        if (a.tail > 6 && free(a) && !lead && clock - a.heard > 40) { a.tail = 0; a.heard = clock; a.greeted = true; say(a, pick(a, LINES.followed)); stop(a, 'heed', 3.5, null); }
      } else a.tail = 0;
      // ---- the city
      if (starts && p.warm % 4 === 0 && a.away < 18 && free(a)) a.dread = a.wetAt;
      if (a.dread && clock >= a.dread) { a.dread = 0; say(a, pick(a, LINES.begins), 2.6); }
      const news = w.news?.find((n) => !a.knows.has(n.id) && Math.hypot(n.x - a.x, n.z - a.z) < 45);
      if (news && (free(a) || a.mode === 'cheer') && p.role !== 'jogger') { a.knows.add(news.id); a.news = news.id; a.clapAt = clock + (p.turn % 15) / 10; a.cheers = news.name; if (!lead) stop(a, 'cheer', 4 + (p.turn % 15) / 10, [news.x, news.z]); }
      if (a.clapAt && clock >= a.clapAt) { a.clapAt = 0; act(a, 'clap', 2.4 + (p.turn % 12) / 10); if (a.away < 20 && !list.some((b) => b.cheered === a.news)) { a.cheered = a.news; say(a, fill(pick(a, LINES.finished), { name: a.cheers }), 4.5); } }
      if (p.role === 'busker' && a.away < 16 && !a.say && clock >= a.chatAt) { a.chatAt = clock + 4 + p.turn % 5; say(a, pick(a, LINES.tune), 1.6); }
      // Two who are together talk now and then, when somebody is near enough to overhear it.
      const mate = p.mate ? folk.get(p.mate) : null;
      if (mate && !p.beside && a.away < 14 && !a.say && !mate.say && clock >= a.chatAt && a.away > 2) { a.chatAt = clock + 11 + p.turn % 10; talkOver(a, mate); }
      if (a.reply && clock >= a.reply.at) { if (!a.say) { say(a, a.reply.text, 2.8); act(a, 'talk', 1.6); } a.reply = null; }
      // ---- moving
      let want = 0, face = p.route ? null : p.yaw;
      if (p.route && (free(a) || (a.mode === 'glare' && p.role === 'jogger'))) want = p.pace * (wet && !p.umbrella && clock >= a.wetAt ? 1.5 : w.fall === 'snow' ? 0.85 : 1);
      if (a.mode === 'heed' || a.mode === 'glare') face = p.sits ? p.yaw : toWalker;
      else if (a.look) face = p.sits ? p.yaw : facing(a.look[0] - a.x, a.look[1] - a.z);
      if (a.mode === 'chat' && a.mate && folk.has(a.mate)) { const m = folk.get(a.mate); face = facing(m.x - a.x, m.z - a.z); }
      if (lead) { want = 0; if (free(a)) { a.v = lead.v; if (!free(lead)) face = lead.mode === 'heed' || lead.mode === 'glare' ? toWalker : lead.look ? facing(lead.look[0] - a.x, lead.look[1] - a.z) : lead.yaw; } else a.v = ease(a.v, 0, dt * 6); } else a.v = Math.abs(want - a.v) < 0.02 ? want : ease(a.v, want, dt * 5);
      const x1 = a.x, z1 = a.z;
      let bx, bz, along = null;
      if (p.route) { a.s = lead ? lead.s : (a.s + a.v * dt) % (2 * p.metres); const at = onRoute(p.route, p.metres, a.s); bx = at.x + (p.lane?.[0] ?? 0); bz = at.z + (p.lane?.[1] ?? 0); along = at.yaw; } else [bx, bz] = p.at;
      if (clock > a.hold) { a.tx = 0; a.tz = 0; }
      const reach = Math.hypot(a.tx, a.tz); if (reach > 1.9) { a.tx *= 1.9 / reach; a.tz *= 1.9 / reach; }
      const ex = a.tx - a.ox, ez = a.tz - a.oz, e = Math.hypot(ex, ez), most = (clock - a.fright < 0.8 ? 4.5 : clock > a.hold ? 0.7 : 2) * dt;
      if (e > 1e-4) {
        const k = Math.min(1, most / e), nx = a.ox + ex * k, nz = a.oz + ez * k;
        // A step aside never ends in a wall or in the road; coming back to the way is always allowed.
        if (clock > a.hold || open(bx + nx, bz + nz)) { a.ox = nx; a.oz = nz; } else if (open(bx + nx, bz + a.oz)) a.ox = nx; else if (open(bx + a.ox, bz + nz)) a.oz = nz; else { a.tx = -a.tx; a.tz = -a.tz; }
      }
      a.x = bx + a.ox; a.z = bz + a.oz;
      const mx = a.x - x1, mz = a.z - z1, moved = Math.hypot(mx, mz);
      a.mx = dt > 0 ? mx / dt : 0; a.mz = dt > 0 ? mz / dt : 0;
      a.stride = moved > 0.0005 * (dt > 0 ? 1 : 0) && a.v + e > 0.05 ? a.stride + moved * 2.4 : 0;
      const heading = face ?? along ?? a.yaw; a.yaw = wrap(a.yaw + wrap(heading - a.yaw) * Math.min(1, dt * (a.act === 'startle' ? 14 : 7)));
      // Eyes: on the walker, on a friend, or idly about.
      if (gaze === null && lead && free(a)) gaze = Math.sin(clock * 0.4 + p.turn) > 0.2 ? wrap(facing(lead.x - a.x, lead.z - a.z) - a.yaw) : 0;
      if (gaze === null && p.role === 'listener') gaze = Math.sin(wing * 2.1 + p.turn) * 0.32; // to the music; clapping is for finished work alone
      if (gaze === null) gaze = Math.sin(clock * 0.5 + p.turn) > 0.75 ? (p.turn % 2 ? 0.7 : -0.7) : 0;
      a.head = ease(a.head, clamp(wrap(gaze), -1.25, 1.25), dt * 6);
      a.umbrella = clamp(a.umbrella + (wet && p.umbrella && clock >= a.wetAt ? 1 : -1) * dt * 2.5, 0, 1);
      if (a.dog) heel(a, dt, w, d, seen);
    }
    apart(list, open, dt);
    for (const f of flocks.values()) fly(f, w, speed, list);
  }
  // Two lines of a written exchange: the first now, the second a moment later.
  function talkOver(a, b) { const [one, two] = pick(a, LINES.chats).split('|'); say(a, one, 2.6); act(a, 'talk', 1.6); b.reply = { at: clock + 2.3, text: two }; }
  // Two walkers who meet stop for a word, if they are the kind who do. Whoever passes the music may stay for a song.
  function meet(list, w) {
    const out = list.filter((a) => free(a) && a.v > 0.4 && (a.p.role === 'walker' || a.p.role === 'stroller' || a.p.role === 'dog') && !list.some((b) => b.p.beside === a.id));
    for (let i = 0; i < out.length; i++) {
      const a = out[i];
      if (!free(a)) continue;
      for (let j = i + 1; j < out.length; j++) {
        const b = out[j];
        if (!free(b) || Math.hypot(a.x - b.x, a.z - b.z) > 1.7 || (a.p.turn + b.p.turn) % 3 === 0 || clock < (a.chatted ?? 0) || clock < (b.chatted ?? 0)) continue;
        const long = 6 + (a.p.turn + b.p.turn) % 5; a.chatted = b.chatted = clock + 70; stop(a, 'chat', long, null); stop(b, 'chat', long, null); a.mate = b.id; b.mate = a.id;
        if (Math.hypot(w.px - a.x, w.pz - a.z) < 18) talkOver(a, b); else act(a, 'wave', 1.2);
        break;
      }
      if (!free(a) || a.p.turn % 5 > 2 || clock < (a.heardAt ?? 0)) continue;
      const m = list.find((b) => b.p.role === 'busker' && Math.hypot(a.x - b.x, a.z - b.z) < 6.5);
      if (m) { a.heardAt = clock + 90; stop(a, 'listen', 7 + a.p.turn % 8, [m.x, m.z]); }
    }
  }
  // Nobody stands in anybody: two who come too close each give way a little.
  function apart(list, open, dt) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], dx = b.x - a.x, dz = b.z - a.z;
      if (Math.abs(dx) > 2.8 || Math.abs(dz) > 2.8 || a.p.sits || b.p.sits) continue;
      const d = Math.hypot(dx, dz);
      // Two who walk towards each other keep to their right, as on any pavement; whoever stands in the way is walked round.
      if (d > 0.7) {
        for (const [who, other, ex, ez] of [[a, b, dx, dz], [b, a, -dx, -dz]]) {
          if (who.v < 0.3 || clock <= who.hold || who.p.beside === other.id || other.p.beside === who.id) continue;
          const c = Math.cos(who.yaw), n = Math.sin(who.yaw), right = ex * c + ez * n, ahead = ex * n - ez * c;
          if (ahead <= 0 || Math.abs(right) > 0.75) continue;
          const aside = other.v < 0.3 ? (right > 0 ? -1 : 1) * (0.85 - Math.abs(right)) : Math.abs(wrap(a.yaw - b.yaw)) > 2.2 ? 0.45 : 0;
          if (aside) { who.tx = (other.v < 0.3 ? who.ox : 0) + c * aside; who.tz = (other.v < 0.3 ? who.oz : 0) + n * aside; who.hold = clock + (other.v < 0.3 ? 2.6 / Math.max(1, who.v) : 1.6); }
        }
        continue;
      }
      const nx = d > 0.02 ? dx / d : Math.cos(a.p.turn), nz = d > 0.02 ? dz / d : Math.sin(a.p.turn), k = Math.min((0.72 - d) / 2, 2.2 * dt);
      // Whoever stands keeps the place, and whoever walks goes round.
      for (const [who, s] of [[a, -1], [b, 1]]) {
        if (!who.p.route && (who === a ? b : a).p.route) continue;
         const ox = who.ox + nx * k * s, oz = who.oz + nz * k * s; if (Math.hypot(ox, oz) < 1.9 && open(who.x - who.ox + ox, who.z - who.oz + oz)) { who.x += ox - who.ox; who.z += oz - who.oz; who.ox = who.tx = ox; who.oz = who.tz = oz; who.hold = Math.max(who.hold, clock + 0.6); } }
    }
  }
  // A dog keeps by its person, until somebody worth a sniff comes close.
  function heel(a, dt, w, d, seen) {
    const g = a.dog, met = seen && d < 4 && Math.hypot(w.vx, w.vz) < 2.5 && clock - a.fright > 3, back = [a.x + Math.cos(a.yaw) * 0.7 - Math.sin(a.yaw) * 0.35, a.z + Math.sin(a.yaw) * 0.7 + Math.cos(a.yaw) * 0.35];
    let [tx, tz] = back;
    if (met) { const dx = w.px - a.x, dz = w.pz - a.z, reach = Math.min(2.2, Math.max(0, d - 0.85)); tx = a.x + dx / (d || 1) * reach; tz = a.z + dz / (d || 1) * reach; }
    if (w.solid(tx, tz, 0.2)) [tx, tz] = back;
    const dx = tx - g.x, dz = tz - g.z, e = Math.hypot(dx, dz), go = e > 6 ? e : Math.min(e, 4 * dt);
    g.sits = e < 0.12 && (met || a.v < 0.2);
    if (e > 0.02) { g.x += dx / e * go; g.z += dz / e * go; g.stride += go * 5; }
    const yaw = g.sits || (met && e < 0.3) ? facing(w.px - g.x, w.pz - g.z) : e > 0.05 ? facing(dx, dz) : a.yaw;
    if (seen || !g.sits) g.yaw = wrap(g.yaw + wrap(yaw - g.yaw) * Math.min(1, dt * 8));
    g.glad = met;
  }
  // Pigeons go up together when somebody walks into them, circle, and come down when it is quiet.
  function fly(f, w, speed, list) {
    const near = w.there ? Math.hypot(w.px - f.x, w.pz - f.z) : Infinity, scare = (w.there && speed > 0.4 && near < 2.4 + speed * 0.6) || list.some((a) => (a.p.role === 'jogger' && Math.hypot(a.x - f.x, a.z - f.z) < 2) || (a.dog && Math.hypot(a.dog.x - f.x, a.dog.z - f.z) < 1.6));
    if (f.state === 'down' && scare) { f.state = 'up'; f.at = wing; f.until = wing + 7 + f.turn % 5; f.ups = (f.ups ?? 0) + 1; }
    else if (f.state === 'up' && wing >= f.until) { if (near < 5 || scare) f.until = wing + 2.5; else { f.state = 'landing'; f.land = wing; } }
    else if (f.state === 'landing' && wing - f.land > 2.4) { f.state = 'down'; f.at = wing; }
  }
  // Every bird as { x, y, z, yaw, wings, peck }: wings is null on the ground, else how far they are up (-1 to 1).
  function birds() {
    const out = [];
    for (const f of flocks.values()) for (let i = 0; i < f.count; i++) {
      const h = mix(f.turn, i), hop = Math.floor(wing / 2.6 + i * 0.37), k = clamp((wing / 2.6 + i * 0.37 - hop) * 9, 0, 1);
      const spot = (n) => { const m = mix(h, n); return [f.x + Math.cos(h % 628 / 100) * (0.4 + h % 17 / 9) + (m % 60 - 30) / 90, f.z + Math.sin(h % 628 / 100) * (0.4 + h % 17 / 9) + ((m >>> 8) % 60 - 30) / 90, (m >>> 16) % 628 / 100]; };
      const a = spot(hop - 1), b = spot(hop), gx = a[0] + (b[0] - a[0]) * k, gz = a[1] + (b[1] - a[1]) * k;
      if (f.state === 'down') { out.push({ x: gx, y: 0.2 + Math.sin(k * Math.PI) * 0.06, z: gz, yaw: b[2], wings: null, peck: k === 1 && Math.sin(wing * 5 + h % 9) > 0.3 }); continue; }
      const t = wing - f.at - i * 0.05, round = (h % 100) / 100 * 0.9 + i / f.count * 2.2 + f.dir * t * 0.75, r = 6.5 + i % 4 * 0.8, ox = f.x + Math.cos(round) * r, oz = f.z + Math.sin(round) * r, oy = 8.2 + i % 5 * 0.45 + Math.sin(t + i) * 0.4;
      const soft = (u) => { const c = clamp(u, 0, 1); return c * c * (3 - 2 * c); }, up = f.state === 'landing' ? 1 - soft((wing - f.land - i * 0.04) / 1.9) : soft(t / 1.6);
      out.push({ x: gx + (ox - gx) * up, y: 0.2 + (oy - 0.2) * Math.pow(up, 0.8), z: gz + (oz - gz) * up, yaw: facing(-Math.sin(round) * f.dir, Math.cos(round) * f.dir), wings: up > 0.02 ? Math.sin(wing * 24 + i * 1.7) : null, peck: false });
    }
    return out;
  }
  // Say hello to somebody: they turn, and answer. What they answer depends on the hour and the
  // weather, on what they are up to, on how often they were asked, and on whether they were run at.
  function talk(id, facts) {
    const a = folk.get(id);
    if (!a) return null;
    const p = a.p, f = facts, n = a.met++, own = LINES[p.role === 'friend' || p.role === 'stroller' ? 'walker' : p.role];
    a.greeted = true;
    let text;
    if (clock - a.fright < 25) { text = pick(a, LINES.cross); a.fright = -99; }
    else if (n === 0) text = pick(a, hellos(p, f));
    else if (n === 1) text = f.waiting ? pick(a, LINES.waiting) : pick(a, own);
    else if (n === 2) text = f.station ? pick(a, LINES.way) : pick(a, own);
    else if (n === 3) text = f.place ? pick(a, LINES.place) : pick(a, own);
    else if (n === 4 && p.route) { text = pick(a, LINES.bye); }
    else text = pick(a, n % 3 === 0 && !p.route ? own : LINES.brief);
    say(a, fill(text, f), 4.2); act(a, n === 4 && p.route ? 'wave' : 'talk', 1.8);
    // After the goodbye they are off, the other way; until then whoever is spoken to stands and faces the walker.
    if (p.route && n >= 4) { const who = p.role === 'friend' ? folk.get(p.beside) ?? a : a; go(who); who.calm = clock + 40; if (n === 4) who.s = 2 * p.metres - who.s; }
    else { const who = p.role === 'friend' ? folk.get(p.beside) ?? a : a; if (!free(who)) go(who); stop(who, 'heed', 9, null); }
    return a.say;
  }
  // Whoever is near enough to say hello to and stands still, or jogs past: the nearest, or null.
  function near(x, z, reach = GREET_REACH) {
    let best = null;
    for (const a of folk.values()) { const d = Math.hypot(a.x - x, a.z - z); if (d <= reach && (a.v < 0.2 || a.p.role === 'jogger') && (!best || d < best.distance)) best = { who: a, distance: d }; }
    return best;
  }
  return {
    visit, step, talk, near, birds,
    clear() { folk.clear(); flocks.clear(); blocks.clear(); raining = null; },
    get people() { return folk; }, get flocks() { return flocks; }, get clock() { return clock; }, get moved() { return wing; },
    // Who has something to say, nearest first.
    talkers: (limit = 3, reach = 20) => [...folk.values()].filter((a) => a.say && a.away < reach).sort((a, b) => a.away - b.away || b.told - a.told).slice(0, limit),
  };
}
