// The city's people. An agent of the app is a persistent character: it has one workplace and one
// seat there, a home, and at any moment one place and one pose, all worked out from the app's
// recorded state. Nothing here calls a model, rolls dice for behaviour, or shows work that was not
// recorded: an idle agent stands idle, a held one waits, and only a working state sits at a desk.
// Passers-by are a separate thing, made from the seed, and are always labelled scenery.
import { hashText, mix, rng } from './rng.mjs';
import { CHUNK, ROAD } from './districts.mjs';
import { interior } from './interior.mjs';

const BUSY = Object.freeze(['planning', 'working', 'tool', 'collaborating', 'testing']);
const HELD = Object.freeze(['blocked', 'failed', 'dependencies']);
// Where a profession works, most fitting type first. A plugin's profession works in the offices.
const WORKPLACES = Object.freeze({
  Architect: ['org_hq', 'planning_rooms', 'agent_office'], Engineer: ['dev_studio', 'agent_office'], Oracle: ['research_lab', 'research_terminals', 'agent_office'],
  Sentinel: ['cybersecurity_hq', 'agent_office'], Archivist: ['infinite_library', 'document_analysis', 'agent_office'], Caretaker: ['operations_center', 'data_center', 'agent_office'],
});
const FALLBACK = Object.freeze(['agent_office', 'staff_tower', 'admin_tower']);
const HOMES = Object.freeze(['agent_apartment', 'staff_tower', 'agent_office']);
export const POSES = Object.freeze(['working', 'waiting', 'held', 'idle', 'off_duty']);
const WORDS = Object.freeze({ working: 'working', waiting: 'waiting for you', held: 'held', idle: 'idle', off_duty: 'off duty' });
// What the owner can dress an agent's character in (M17): a top and trousers from fixed colours, and
// a hat. Saved as indexes and a name, so a file from outside can only pick from these. An agent with
// no choice keeps the outfit colour of its HR avatar, darker trousers of the same colour, and no hat.
export const WEAR = Object.freeze({
  tops: Object.freeze([['Slate', '#6b7280'], ['Brick', '#b4423c'], ['Harbour blue', '#2f6f8f'], ['Moss', '#3f7d4e'], ['Mustard', '#c9a13b'], ['Plum', '#6a4c93'], ['Linen', '#d7d3c8'], ['Ink', '#1f2933']].map(Object.freeze)),
  bottoms: Object.freeze([['Charcoal', '#33384a'], ['Ink', '#1f2933'], ['Umber', '#5b4a3a'], ['Slate', '#6b7280'], ['Denim', '#27425c'], ['Linen', '#d7d3c8']].map(Object.freeze)),
  hats: Object.freeze([['none', 'No hat'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['hard_hat', 'Hard hat'], ['brim', 'Brimmed hat']].map(Object.freeze)),
});
export const HAT_IDS = Object.freeze(WEAR.hats.map(([id]) => id));
const text = (v, n = 60) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n) : '');
const hex = (v, fallback) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);
const first = (buildings, types) => { for (const t of types) { const b = buildings.find((x) => x.type === t); if (b) return b; } return null; };

// The pose an agent's recorded state stands for. suspended is the HR switch; it wins over the rest.
export function poseOf(agent) {
  if (agent.suspended === true) return 'off_duty';
  if (BUSY.includes(agent.state)) return 'working';
  if (agent.state === 'approval') return 'waiting';
  if (HELD.includes(agent.state)) return 'held';
  return 'idle';
}
// Who works where. agents is the recorded roster in hiring order; buildings is directory(seed, edits).
// An agent keeps its seat when others are hired after it: seats are handed out in hiring order,
// each agent taking the seat its id points at, or the next free one.
// posts is the owner's own placing of agents (agent id to building id); it wins over the profession.
// homes is the owner's choice of where an agent lives (agent id to building id): any building
// that is there. Without one, every agent lives where the city houses its staff (the first of HOMES).
export function staffing(agents, buildings, posts = {}, homes = {}) {
  const out = new Map(), taken = new Map();
  for (const a of Array.isArray(agents) ? agents : []) {
    if (!a || typeof a.id !== 'string') continue;
    const chosen = typeof posts?.[a.id] === 'string' ? buildings.find((b) => b.id === posts[a.id] && interior(b)) : null;
    const work = chosen ?? first(buildings, WORKPLACES[a.profession] ?? FALLBACK) ?? first(buildings, FALLBACK);
    const own = typeof homes?.[a.id] === 'string' ? buildings.find((b) => b.id === homes[a.id]) : null, home = own ?? first(buildings, HOMES) ?? work;
    if (!work) continue;
    const room = interior(work), seats = room?.seats ?? [], used = taken.get(work.id) ?? new Set();
    let seat = null;
    if (seats.length) {
      let n = hashText(a.id) % seats.length;
      for (let tries = 0; tries < seats.length && used.has(n); tries++) n = (n + 1) % seats.length;
      if (!used.has(n)) { used.add(n); seat = n; }
    }
    taken.set(work.id, used);
    out.set(a.id, { agentId: a.id, workId: work.id, homeId: home.id, seat, placed: !!chosen, housed: !!own });
  }
  return out;
}
// A spot on the walk in front of a building's door, one per person, so nobody stands in the door
// or inside anybody else. n counts the people waiting at that door.
function byDoor(building, n) {
  const ns = building.rot === 0 || building.rot === 2, out = building.rot === 0 ? [0, 1] : building.rot === 2 ? [0, -1] : building.rot === 1 ? [-1, 0] : [1, 0];
  const side = (n % 2 ? 1 : -1) * (1.8 + Math.floor(n / 2) * 1.1);
  return { x: building.door[0] + (ns ? side : 0) + out[0] * 0.6, z: building.door[1] + (ns ? 0 : side) + out[1] * 0.6, yaw: Math.atan2(out[0], -out[1]) };
}
// Every agent as a character: who it is, where it is, and what it is doing, in words.
// state is the window's harnessState answer. Returns [] when nothing is recorded.
// more.homes and more.wear are the owner's choices saved with the city (a home, and clothing).
export function peopleOf(state, buildings, posts = {}, more = {}) {
  const agents = Array.isArray(state?.agents) ? state.agents : [], tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  const pick = (list, i) => (Number.isInteger(i) && list[i] ? list[i][1] : null);
  const staff = staffing(agents, buildings, posts, more?.homes ?? {}), byId = new Map(buildings.map((b) => [b.id, b])), waiting = new Map(), out = [];
  for (const a of agents) {
    const post = staff.get(a?.id);
    if (!post) continue;
    const pose = poseOf(a), work = byId.get(post.workId), home = byId.get(post.homeId), room = interior(work), seat = post.seat === null ? null : room.seats[post.seat];
    const job = tasks.find((t) => t.agentId === a.id && !['done', 'failed', 'cancelled'].includes(t.status));
    // Working and held agents are at their seat, inside. Idle, waiting and off-duty ones are on
    // the street by a door, where they can be seen: at work, or at home when off duty.
    const inside = (pose === 'working' || pose === 'held') && !!seat, at = pose === 'off_duty' ? home : work;
    let place;
    if (inside) place = { space: 'room', buildingId: work.id, x: seat.x, z: seat.z, yaw: seat.rot === 2 ? 0 : seat.rot === 0 ? Math.PI : seat.rot === 1 ? -Math.PI / 2 : Math.PI / 2, seated: pose === 'working' };
    else { const n = waiting.get(at.id) ?? 0; waiting.set(at.id, n + 1); place = { space: 'street', buildingId: at.id, ...byDoor(at, n), seated: false }; }
    const name = text(a.name, 40) || 'Unnamed agent', profession = text(a.profession, 40);
    const worn = more?.wear?.[a.id] ?? null;
    out.push({ id: a.id, name, profession, pose, scripted: a.scripted === true, workId: work.id, homeId: home.id, housed: post.housed, seat: post.seat, place,
      // bottom null: trousers a shade darker than the top, as before anything was chosen.
      look: { skin: hex(a.avatar?.skin, '#dbb899'), top: pick(WEAR.tops, worn?.top) ?? hex(a.avatar?.outfit, '#6b7280'), bottom: pick(WEAR.bottoms, worn?.bottom), hair: hex(a.avatar?.hairColor, '#292120'),
        hat: HAT_IDS.includes(worn?.hat) ? worn.hat : 'none', robot: a.avatar?.body === 'robot', chosen: !!worn },
      job: job ? text(job.title, 80) : null,
      line: `${name}, ${profession || 'agent'}: ${WORDS[pose]}` + (job && pose !== 'idle' && pose !== 'off_duty' ? ` on “${text(job.title, 80)}”` : '') + (a.scripted === true ? ' (scripted, not AI)' : '') + '.' });
  }
  return out;
}
// Agents whose workplace a building is, as ids, for the building record.
export const employeesOf = (people, buildingId) => people.filter((p) => p.workId === buildingId).map((p) => p.id);

// Passers-by: scenery, made from the seed alone. Each walks a fixed stretch of one block's walk,
// there and back, so the same seed shows the same street life everywhere. They carry no name, no
// state and no link to anything real.
export const PASSERBY_LABEL = 'A passer-by. Scenery: nobody real.';
export function passersBy(seed, cx, cz, density = 1) {
  // They keep to the far walk of the block (its south and east edge), which holds no street furniture.
  // density is the owner's choice of street life: under 1 thins the usual walkers out, over 1 adds
  // more after them, so the walkers a block has at its usual density stay who and where they are.
  const r = rng(mix(hashText(seed + ':people'), cx, cz)), usual = r() % 3, out = [], lo = ROAD + 3, hi = CHUNK - 3;
  const count = density < 1 ? Math.floor(usual * density) : density > 1 ? Math.round(usual * density) + 1 : usual;
  for (let i = 0; i < count; i++) {
    const north = r() % 2 === 0, from = lo + r() % 20, to = hi - r() % 20, speed = 10 + r() % 6, phase = r() % 1000, tone = r() % 4;
    out.push({ id: `p_${cx}_${cz}_${i}`, scenery: true, along: north ? 'x' : 'z', fixed: (north ? cz : cx) * CHUNK + CHUNK - 1, from: (north ? cx : cz) * CHUNK + from, to: (north ? cx : cz) * CHUNK + to, speed: speed / 10, phase, tone });
  }
  return out;
}
// Where a passer-by is at a time in seconds: { x, z, yaw, stride }.
export function passerAt(p, seconds) {
  const span = Math.max(1, p.to - p.from), t = (seconds * p.speed + p.phase) % (2 * span), forward = t < span, d = forward ? t : 2 * span - t;
  const along = p.from + d, x = p.along === 'x' ? along : p.fixed, z = p.along === 'x' ? p.fixed : along;
  return { x, z, yaw: p.along === 'x' ? (forward ? Math.PI / 2 : -Math.PI / 2) : (forward ? Math.PI : 0), stride: d * 2.4 };
}
