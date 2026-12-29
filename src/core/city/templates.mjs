// Ready-made things to build with: building templates for the placing tool, and example layouts
// that show what an arranged city looks like. Plain data, checked by the same contract as
// anything an owner makes. No tool is locked behind a currency or a level.
import { DEFAULT_SEED, FORMAT } from './schema.mjs';

// A template is a starting point: a type, a look and a footprint. The owner names it.
export const BUILDING_TEMPLATES = Object.freeze([
  { id: 'small-office', label: 'Small office', type: 'vacant', style: 'brutalist', floors: 3, w: 12, d: 12 },
  { id: 'glass-office', label: 'Glass office', type: 'vacant', style: 'glass', floors: 8, w: 16, d: 14 },
  { id: 'tower', label: 'Tower', type: 'vacant', style: 'tower', floors: 16, w: 18, d: 18 },
  { id: 'shop', label: 'Shop', type: 'vacant', style: 'shop', floors: 2, w: 10, d: 10 },
  { id: 'hall', label: 'Hall', type: 'vacant', style: 'hall', floors: 3, w: 20, d: 14 },
  { id: 'warehouse', label: 'Warehouse', type: 'vacant', style: 'warehouse', floors: 2, w: 22, d: 14 },
  { id: 'apartments', label: 'Apartment block', type: 'vacant', style: 'apartment', floors: 5, w: 14, d: 12 },
  { id: 'house', label: 'House', type: 'vacant', style: 'house', floors: 2, w: 8, d: 8 },
  { id: 'server-hall', label: 'Server hall', type: 'vacant', style: 'datacenter', floors: 3, w: 18, d: 16 },
].map((t) => Object.freeze(t)));
export const templateOf = (id) => BUILDING_TEMPLATES.find((t) => t.id === id) ?? null;

const layout = (name, about, edits) => Object.freeze({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), about, layout: { format: FORMAT, seed: DEFAULT_SEED, name, edits } });
const B = (n, name, style, floors, x, z, w, d, rot, extra = {}) => ({ id: `u_00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name, type: 'vacant', style, tint: n % 4, floors, x, z, w, d, rot, ...extra });
const K = (n, part, x, z, rot = 0) => ({ id: 'k_' + n.toString(16).padStart(8, '0'), part, x, z, rot });
// East of the twelve districts the first outer district starts at block 8. These layouts build there,
// so they change nothing an owner is likely to have touched. Each lays out the blocks it builds on, so
// it fits whatever the seed grew there; loading one keeps the owner's seed.
export const EXAMPLE_LAYOUTS = Object.freeze([
  layout('Harbour Yard', 'A named outer district east of the city: a warehouse row on a landscaped block, a pedestrian street and parked vans.', {
    buildings: [B(1, 'Harbour Depot', 'warehouse', 2, 8 * 64 + 12, 12, 22, 14, 0), B(2, 'Customs Hall', 'hall', 3, 8 * 64 + 38, 12, 20, 14, 0), B(3, 'Night Canteen', 'shop', 2, 8 * 64 + 12, 40, 10, 10, 2, { room: 'shop' })],
    overrides: {}, removed: [], posts: {}, districts: { outer_4_1: { name: 'Harbour Yard', color: '#7fb8d9' } },
    blocks: { '8,0': { pattern: 'park' }, '9,0': { pattern: 'park' }, '8,1': { street: 'walk' } },
    props: [K(1, 'van', 8 * 64 + 30, 36, 1), K(2, 'van', 8 * 64 + 30, 44, 1), K(3, 'bench', 8 * 64 + 44, 44, 0), K(4, 'streetlight', 8 * 64 + 40, 40, 0), K(5, 'tree_large', 8 * 64 + 54, 50, 0)], theme: 'standard' }),
  layout('After Hours', 'The whole city in the corporate-noir theme, with a plaza and a quiet park south of the twelve districts.', {
    buildings: [], overrides: {}, removed: [], posts: {}, districts: { outer_1_3: { name: 'South Gardens', color: '#6fae8a' } },
    blocks: { '0,5': { pattern: 'plaza' }, '1,5': { pattern: 'park' }, '0,6': { pattern: 'park', street: 'walk' } }, props: [K(6, 'bus_stop', 0 * 64 + 20, 5 * 64 + 9, 0)], theme: 'noir' }),
  layout('Company Town', 'A small company quarter north-east of the city: an office, flats and a machine hall around a plaza, in the empty-mall theme.', {
    buildings: [B(4, 'Founders Office', 'glass', 8, 8 * 64 + 12, -3 * 64 + 12, 16, 12, 0, { room: 'office' }), B(5, 'Company Flats', 'apartment', 5, 8 * 64 + 44, -3 * 64 + 12, 14, 12, 0, { room: 'home' }),
      B(6, 'Machine Hall', 'datacenter', 3, 8 * 64 + 12, -3 * 64 + 46, 18, 14, 2, { room: 'server_hall' })],
    overrides: {}, removed: [], posts: {}, districts: { outer_4_0: { name: 'Company Town', color: '#d9b36f' } }, blocks: { '8,-3': { pattern: 'plaza' }, '9,-3': { pattern: 'park' } },
    props: [K(7, 'car', 8 * 64 + 50, -3 * 64 + 50, 0), K(8, 'car', 8 * 64 + 54, -3 * 64 + 50, 0), K(10, 'bench', 8 * 64 + 36, -3 * 64 + 56, 2)], theme: 'mall' }),
]);
export const exampleOf = (id) => EXAMPLE_LAYOUTS.find((e) => e.id === id) ?? null;
