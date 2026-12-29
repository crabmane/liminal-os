// Furnished rooms to start from. Each is an ordinary room the owner can change in every way.
import { emptyRoom, change } from './room.mjs';
const build = (settings, things) => () => {
  let room = { ...emptyRoom(), ...settings };
  for (const [part, x, z, rot = 0, more = {}] of things) room = change(room, { do: 'add', part, x, z, rot, ...more });
  return room;
};
const NIGHT = [['desk_night', 3.5, 0.45], ['pc_tower', 3.5, 0.42], ['lamp_floor', 1.6, 0.5]];
export const starterRoom = build({}, NIGHT);
export const IDEAS = Object.freeze([
  { id: 'night', name: 'Night desk', about: 'A desk, a lamp and the PC.', room: starterRoom },
  { id: 'empty', name: 'Empty room', about: 'Bare walls and a floor.', room: build({}, []) },
].map(Object.freeze));
