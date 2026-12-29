// Furnished rooms to start from. Each is an ordinary room the owner can change in every way.
// A thing is [part, x, z, quarter turns, extras]; 0 faces south, 1 west, 2 north, 3 east. A wall thing
// only needs to be near its wall. Small things are listed after what they stand on.
import { emptyRoom, change } from './room.mjs';
import { WALLS, FLOORS } from './catalog.mjs';
const surface = (list, [id, a, b]) => { const s = list.find((f) => f.id === id); return { id, a: a ?? s.a, b: b ?? s.b }; };
const build = ({ wall = ['paint'], floor = ['planks'], trim, ceiling, ...settings }, things) => () => {
  const bare = emptyRoom();
  let room = { ...bare, ...settings, finish: { wall: surface(WALLS, wall), floor: surface(FLOORS, floor), trim: trim ?? bare.finish.trim, ceiling: ceiling ?? bare.finish.ceiling } };
  for (const [part, x, z, rot = 0, more = {}] of things) room = change(room, { do: 'add', part, x, z, rot, ...more });
  return room;
};
const c = (a, b, third) => ({ c: { ...(a ? { $a: a } : {}), ...(b ? { $b: b } : {}), ...(third ? { $c: third } : {}) } });

export const starterRoom = build({ name: 'My room', size: { w: 6, d: 5, h: 3 }, mood: 'night', view: 'city', wall: ['paint'], trim: '#e8dcc6' }, [
  ['window_wide', 3.2, 0], ['desk_night', 3.2, 0.4], ['pc_tower', 3.0, 0.36], ['lamp_desk', 3.75, 0.36], ['mug_cocoa', 2.55, 0.55], ['chair_desk', 3.0, 1.1, 2],
  ['bed_single', 0.55, 1.1], ['shelf_wall', 0, 1.4, 3], ['poster_square', 0.9, 0], ['lamp_floor', 5.55, 0.45], ['plant_tall', 5.5, 1.4],
  ['rug_round', 3.1, 2.6], ['lamp_lantern', 3.1, 2.7, 0, c('#ffb070')], ['lamp_strings', 0, 1.3, 3], ['table_coffee', 0.6, 2.55, 0], ['lamp_mushroom', 0.6, 2.55], ['bookcase_tall', 5.8, 3.1, 1], ['door_wood', 4.8, 5, 2], ['cat_station', 1.1, 3.2],
]);
export const IDEAS = Object.freeze([
  { id: 'night', name: 'Night desk', about: 'A small warm room: bed, desk and PC under a window full of city.', room: starterRoom },
  { id: 'arcade', name: 'Arcade cave', about: 'Cabinets, a claw machine, neon and a loud carpet.', room: build({ name: 'Arcade cave', size: { w: 8, d: 6, h: 3 }, mood: 'neon', view: 'atrium', wall: ['paint', '#3a2660', '#241840'], floor: ['confetti'], trim: '#ff5fb0', ceiling: '#2b2440' }, [
    ['arcade_cabinet', 0.6, 0.45], ['arcade_cabinet', 1.5, 0.45, 0, c('#8e2f55', '#f2c14e')], ['arcade_cabinet', 2.4, 0.45, 0, c('#2f6e5a', '#6fe0ff')], ['neon_sign', 4.3, 0, 0, { text: 'NIGHT SHIFT' }],
    ['desk_corner', 4.5, 0.4, 0, c('#565064')], ['terminal_cube', 4.2, 0.35], ['boombox', 5.15, 0.35], ['chair_desk', 4.2, 1.15, 2, c('#7a3fa0')],
    ['claw_machine', 6.4, 0.45], ['vending_machine', 7.5, 0.5], ['pinball_table', 0.75, 2.5, 3], ['booth_seat', 7.65, 2.6, 1], ['table_round', 6.7, 2.6], ['mug_cocoa', 6.7, 2.6],
    ['rug_checker', 4, 3.3], ['beanbag', 2.2, 4.8, 2], ['lamp_tube', 4, 3, 0, c('#c9a0ff')], ['clock_wall', 8, 4.4, 1], ['door_station', 4, 6, 2],
  ]) },
  { id: 'greenhouse', name: 'Greenhouse den', about: 'A desk among leaves, with grow lights and a hammock of green.', room: build({ name: 'Greenhouse den', size: { w: 7, d: 6, h: 3.6 }, mood: 'green', view: 'forest', wall: ['boards', '#7d9a78', '#6c8a6a'], floor: ['garden'], trim: '#e8dcc6' }, [
    ['window_wide', 2.2, 0], ['window_wide', 4.9, 0, 0, c('#d8cfb8', '#5a8f52')], ['desk_night', 2.2, 0.4, 0, c('#c79a62', '#5a6b42')], ['laptop_chunky', 2.1, 0.4], ['vase_flowers', 2.8, 0.3], ['chair_wood', 2.1, 1.1, 2],
    ['plant_planter', 4.9, 0.25], ['plant_tree', 6.45, 0.6], ['plant_tall', 0.45, 0.5], ['plant_planter', 0.2, 2.2, 3], ['plant_cactus', 0.4, 3.3],
    ['table_work', 6.6, 3.0, 1], ['teapot_set', 6.55, 2.6, 1], ['lamp_mushroom', 6.6, 3.5], ['bench_wait', 3.6, 5.5, 2], ['rug_mats', 3.4, 3.2], ['cushion_floor', 3.0, 3.2], ['table_coffee', 4.0, 3.2], ['lamp_candles', 4.0, 3.2],
    ['plant_hanging', 1.2, 2], ['plant_hanging', 5.4, 2.2], ['lamp_lantern', 3.5, 3, 0, c('#ffe08a')], ['cat_station', 1.2, 4.7], ['plant_fern', 6.4, 5.4],
  ]) },
  { id: 'station', name: 'Station cabin', about: 'A crew bunk out past the last stop, with a porthole on the stars.', room: build({ name: 'Station cabin', size: { w: 6, d: 5, h: 2.6 }, mood: 'moon', view: 'space', wall: ['metal'], floor: ['deck'], trim: '#c4bccb', ceiling: '#8b8fa4' }, [
    ['bed_pod', 0.7, 1.2], ['window_porthole', 2.1, 0], ['window_porthole', 4.9, 0], ['desk_corner', 3.5, 0.4, 0, c('#c4bccb', '#565064')], ['terminal_cube', 3.2, 0.35], ['lamp_desk', 4.1, 0.35, 0, c('#d9953f')], ['globe_desk', 2.7, 0.35], ['chair_desk', 3.2, 1.15, 2, c('#e0a34a')],
    ['locker_row', 5.75, 1.3, 1], ['terminal_wall', 6, 2.8, 1], ['crate_wood', 5.6, 4.5, 0, c('#8b8499', '#d9953f')], ['robot_pet', 5.6, 4.5], ['door_station', 3, 5, 2],
    ['rug_runner', 3, 2.9, 1, c('#2f6e7a', '#e8dcc6')], ['map_star', 0, 3.4, 3], ['shelf_wall', 0, 4.4, 3], ['lamp_tube', 3, 2.5],
  ]) },
  { id: 'library', name: 'Library nook', about: 'Tall shelves, a soft chair, a lamp and rain on the glass.', room: build({ name: 'Library nook', size: { w: 6, d: 5.5, h: 3 }, mood: 'night', view: 'rain', wall: ['wainscot', '#4f6a5a', '#6b4630'], floor: ['parquet'], trim: '#d9953f' }, [
    ['bookcase_tall', 0.55, 0.2], ['bookcase_tall', 1.55, 0.2], ['window_tall', 2.6, 0], ['desk_night', 4.0, 0.4, 0, c('#6b3a2a', '#3a2620')], ['pc_tower', 3.8, 0.36, 0, c('#c9b88a', '#8a7a5a')], ['lamp_desk', 4.55, 0.36, 0, c('#2f6e4a')], ['chair_wood', 3.8, 1.1, 2],
    ['bookcase_tall', 5.4, 0.2], ['bookcase_low', 0.2, 2.0, 3], ['globe_desk', 0.2, 1.65], ['clock_alarm', 0.2, 2.35, 3], ['frame_square', 0, 3.3, 3],
    ['rug_woven', 3.2, 3.0], ['chair_arm', 1.3, 3.6, 3, c('#8e4560', '#a85c78')], ['table_coffee', 2.5, 3.6, 1], ['books_stack', 2.5, 3.4], ['mug_cocoa', 2.5, 3.9],
    ['lamp_floor', 0.6, 4.6], ['lamp_lantern', 3.0, 3.0, 0, c('#ffc070')], ['lamp_floor', 5.6, 4.55, 0, c('#ffc070', '#6b4a30')], ['lamp_candles', 2.5, 3.65], ['lamp_desk', 0.2, 2.0, 3, c('#2f6e4a')], ['sofa_long', 5.5, 3.3, 1, c('#2f5a50', '#3f7a6a')], ['clock_wall', 6, 1.4, 1], ['plant_fern', 2.4, 5.0], ['cat_station', 3.6, 4.6], ['door_wood', 4.6, 5.5, 2, c('#6b3a2a')],
  ]) },
  { id: 'vapor', name: 'Vapor lounge', about: 'Pink dusk, a sea window, a tube television and soft corners.', room: build({ name: 'Vapor lounge', size: { w: 7, d: 6, h: 3 }, mood: 'dusk', view: 'sea', wall: ['sunset', '#ff9ab0', '#6a4a9a'], floor: ['checker', '#e8c8e0', '#5ab8c0'], trim: '#6fe0d0' }, [
    ['window_wide', 3.5, 0, 0, c('#f6f0e2', '#3fb5c4')], ['column_round', 1.5, 0.25, 0, c('#f4c8d8', '#c367c9')], ['column_round', 5.5, 0.25, 0, c('#f4c8d8', '#c367c9')], ['plant_tall', 0.5, 0.5, 0, c('#2f8f6a', '#f4a8d8')], ['plant_tall', 6.5, 0.5, 0, c('#2f8f6a', '#f4a8d8')],
    ['table_coffee', 3.5, 0.5, 0, c('#f6f0e2', '#c367c9')], ['tv_crt', 3.5, 0.5, 0, c('#c4bccb', '#f4a8d8')], ['rug_round', 3.5, 2.6, 0, c('#c367c9', '#a4eae0', '#f48b6a')], ['sofa_long', 3.5, 3.5, 2, c('#3fb5c4', '#7fd0d8', '#f4a8d8')],
    ['desk_corner', 0.4, 2.8, 3, c('#f4a8d8', '#7a3fa0')], ['laptop_chunky', 0.4, 2.8, 3], ['lamp_lava', 0.4, 2.05], ['record_player', 0.4, 3.5, 3], ['chair_desk', 1.15, 2.8, 1, c('#3fb5c4', '#f6f0e2')],
    ['lamp_floor', 6.5, 3.4, 0, c('#ff9ab0', '#7a3fa0')], ['neon_sign', 7, 2.0, 1, { text: 'stay a while', c: { $a: '#6fe0ff', $c: '#ff5fb0' } }], ['frame_square', 0, 4.6, 3, c('#f4a8d8')], ['beanbag', 5.8, 4.8, 2, c('#f48b6a', '#f9c5a0')], ['bookcase_low', 6.8, 4.5, 1, c('#f6f0e2', '#c367c9')], ['tank_fish', 6.8, 4.5, 1], ['door_wood', 1.4, 6, 2, c('#c367c9', '#7a3fa0')],
  ]) },
  { id: 'workshop', name: 'Workshop', about: 'A bench, a tool board, crates and a drawing table by the blinds.', room: build({ name: 'Workshop', size: { w: 7, d: 5.5, h: 3 }, mood: 'warm', view: 'suburb', wall: ['brick'], floor: ['concrete'], trim: '#565064' }, [
    ['table_work', 1.3, 0.4], ['lamp_desk', 0.8, 0.35, 0, c('#e2574c')], ['pegboard_tools', 1.3, 0], ['window_square', 3.1, 0, 0, c('#565064')], ['desk_corner', 5.2, 0.4, 0, c('#a4713f', '#33363d')], ['pc_tower', 4.9, 0.36], ['radio_desk', 5.9, 0.36], ['chair_desk', 4.9, 1.15, 2, c('#565064', '#d9953f')],
    ['letter_board', 5.3, 0, 0, { text: 'measure twice' }], ['cabinet_file', 6.75, 0.3], ['table_draw', 6.6, 2.4, 1], ['stool_round', 5.7, 2.4],
    ['shelf_cube', 0.2, 2.2, 3], ['vase_flowers', 0.2, 1.85], ['easel_stand', 0.7, 3.6, 3], ['crate_wood', 6.6, 4.3], ['crate_wood', 6.6, 4.85], ['crate_wood', 6.0, 4.9, 0, c('#8a5a34', '#5c3d28')],
    ['rug_woven', 3.5, 3.0, 0, c('#565064', '#b59a64', '#d9953f')], ['door_wood', 3.5, 5.5, 2], ['lamp_tube', 2, 2.3], ['lamp_tube', 5, 2.3], ['guitar_stand', 0.4, 4.9, 3],
  ]) },
  { id: 'empty', name: 'Empty room', about: 'Bare walls and a floor.', room: build({}, []) },
].map(Object.freeze));
