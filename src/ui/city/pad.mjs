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
export const PAD_HELP = 'Controller: left stick walks, right stick looks, A uses a door, B sprints, X map, Y camera, Start fast travel.';
