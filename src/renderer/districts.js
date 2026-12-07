// Service districts behind the store (spec §4): what the office screens and warehouse stock show.
// Pure functions so the rules are testable; world.js turns them into meshes.

// An office monitor shows its agent's live state, from the same records that place the figures.
export function screenFor(agent, tasks) {
  const mine = tasks.filter((t) => t.agent_id === agent.id);
  if (mine.some((t) => t.status === 'running' || t.status === 'verifying')) return { state: 'working', color: 0x5fb3a6, label: 'WORKING' };
  if (mine.some((t) => t.status === 'waiting_approval')) return { state: 'waiting', color: 0xffb35c, label: 'WAITING FOR YOU' };
  if (agent.status === 'working') return { state: 'working', color: 0x5fb3a6, label: 'WORKING' };
  return { state: 'idle', color: 0x22302e, label: 'IDLE' };
}

// Desk slots in the office (x 18..28, z -40..-29), facing the walkway along z = -34.4.
export const DESKS = [[20.5, -38], [23, -38], [25.5, -38], [20.5, -30.8], [23, -30.8], [25.5, -30.8]];

// One carton per database backup, stacked on pallets: newest first, at most `perStack` high.
// Returns [{ x, y, z, i }] with y the carton's bottom; cartons beyond the pallets' room are dropped
// and reported in `overflow`, so the scene never claims more stock than it shows.
export function cartonLayout(count, { pallets, perStack = 4, perPallet = 4, size = 0.6 }) {
  const out = [];
  const cap = pallets.length * perPallet * perStack;
  for (let i = 0; i < Math.min(count, cap); i++) {
    const stack = Math.floor(i / perStack), level = i % perStack;
    const [px, pz] = pallets[Math.floor(stack / perPallet)];
    const s = stack % perPallet;
    out.push({ x: px + ((s % 2) - 0.5) * (size + 0.05), y: 0.15 + level * size, z: pz + (Math.floor(s / 2) - 0.5) * (size + 0.05), i });
  }
  return { cartons: out, overflow: Math.max(0, count - cap) };
}
