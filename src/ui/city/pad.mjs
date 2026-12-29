// A game controller as city input. Pure: it turns one reading of a standard-mapping gamepad into
// held actions, a look direction and the actions that were pressed since the last reading.
const DEAD = 0.25;
const HELD = Object.freeze({ 1: 'sprint' });                                                 // B
const PRESSED = Object.freeze({ 0: 'use', 2: 'map', 3: 'camera', 9: 'travel', 4: 'zoomOut', 5: 'zoomIn' }); // A X Y Start LB RB
const DPAD = Object.freeze({ 12: 'forward', 13: 'back', 14: 'left', 15: 'right' });
const down = (b) => !!b && (b === true || b.pressed === true || (typeof b.value === 'number' && b.value > 0.5));

// memory is an object the caller keeps between readings ({}), so a held button fires once.
export function readPad(pad, memory = {}) {
  const out = { held: {}, look: [0, 0], pressed: [] };
  if (!pad || pad.connected === false || !Array.isArray(pad.buttons ?? []) && typeof pad.buttons?.length !== 'number') return out;
  const axes = pad.axes ?? [], buttons = pad.buttons ?? [];
  const lx = Math.abs(axes[0] ?? 0) > DEAD ? axes[0] : 0, ly = Math.abs(axes[1] ?? 0) > DEAD ? axes[1] : 0;
  if (ly < 0) out.held.forward = true; if (ly > 0) out.held.back = true;
  if (lx < 0) out.held.left = true; if (lx > 0) out.held.right = true;
  out.look = [Math.abs(axes[2] ?? 0) > DEAD ? axes[2] : 0, Math.abs(axes[3] ?? 0) > DEAD ? axes[3] : 0];
  for (const [i, action] of Object.entries(DPAD)) if (down(buttons[i])) out.held[action] = true;
  for (const [i, action] of Object.entries(HELD)) if (down(buttons[i])) out.held[action] = true;
  for (const [i, action] of Object.entries(PRESSED)) {
    const now = down(buttons[i]);
    if (now && !memory[i]) out.pressed.push(action);
    memory[i] = now;
  }
  return out;
}
// Consume the first controller gesture on a saver until all mapped controls are neutral.
export function padThroughCover(pad, memory, latch, activity, covered = false) {
  const read = readPad(pad, memory);
  const active = Object.values(read.held).some(Boolean) || read.look.some(Boolean) ||
    Object.keys(PRESSED).some(i => down(pad?.buttons?.[i]));
  if (!active) latch.waking = false;
  if (active && (activity?.() || covered)) latch.waking = true;
  if (covered || latch.waking) return null;
  return read;
}
export const PAD_HELP = 'Controller: left stick walks, right stick looks, A uses a door, B sprints, X map, Y camera, Start fast travel.';
