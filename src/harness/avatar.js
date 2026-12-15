'use strict';
// Modular avatars: a few parts, each from a fixed list, so any combination draws correctly.
// The six professions start from the looks in docs/dream-colony/visuals (original art).
const PARTS = Object.freeze({
  body: ['person', 'robot'],
  skin: ['#f6d7b8', '#e8b98f', '#c98e62', '#9a6440', '#6b4428', '#c8d0d8'],
  hair: ['none', 'short', 'long', 'bun', 'spiky', 'swept'],
  hairColor: ['#f4f1ea', '#2b2118', '#6b3e1f', '#d9a441', '#b8442f', '#6a5acd'],
  outfit: ['#3b6fd8', '#1fa39a', '#7d4cc9', '#6b7280', '#b08d57', '#d9534f', '#3f8f4a'],
  accessory: ['none', 'glasses', 'visor', 'hat', 'headband', 'antenna', 'sparkle'],
});
const PROFESSIONS = Object.freeze({
  Architect: { focus: 'system design', avatar: { body: 'person', skin: '#f6d7b8', hair: 'swept', hairColor: '#f4f1ea', outfit: '#3b6fd8', accessory: 'glasses' } },
  Engineer: { focus: 'software development', avatar: { body: 'person', skin: '#c98e62', hair: 'short', hairColor: '#2b2118', outfit: '#1fa39a', accessory: 'headband' } },
  Oracle: { focus: 'research', avatar: { body: 'person', skin: '#e8b98f', hair: 'long', hairColor: '#6a5acd', outfit: '#7d4cc9', accessory: 'hat' } },
  Sentinel: { focus: 'security review', avatar: { body: 'person', skin: '#9a6440', hair: 'short', hairColor: '#2b2118', outfit: '#6b7280', accessory: 'visor' } },
  Archivist: { focus: 'memory and documentation', avatar: { body: 'person', skin: '#f6d7b8', hair: 'bun', hairColor: '#6b3e1f', outfit: '#b08d57', accessory: 'glasses' } },
  Caretaker: { focus: 'infrastructure and upkeep', avatar: { body: 'robot', skin: '#c8d0d8', hair: 'none', hairColor: '#2b2118', outfit: '#1fa39a', accessory: 'antenna' } },
});
const DEFAULT = PROFESSIONS.Engineer.avatar;

// Fills missing parts from the profession's look and refuses anything not in the part lists.
// A plugin profession passes its own look as `base`.
function normalize(avatar, profession, base = null) {
  base = PROFESSIONS[profession]?.avatar || base || DEFAULT;
  if (avatar == null) return { ...base };
  if (typeof avatar !== 'object' || Array.isArray(avatar)) throw Error('Invalid avatar.');
  const out = { ...base };
  for (const [k, v] of Object.entries(avatar)) {
    if (!Object.hasOwn(PARTS, k)) throw Error(`Avatars have no "${k}" part.`);
    if (!PARTS[k].includes(v)) throw Error(`Choose a ${k} from the list.`);
    out[k] = v;
  }
  return out;
}

module.exports = { PARTS, PROFESSIONS, normalize };
