// Extract the canonical map data. No generated guesses or new art dependencies.
import { writeFileSync } from 'node:fs';
import { DISTRICTS, BRIDGES, SERVICES, GATES, HIDDEN_DOORS } from '../../src/ui/colony-map.mjs';
import { ROOMS, accessible } from '../../src/ui/map.mjs';
writeFileSync(new URL('./data/atlas.json', import.meta.url), JSON.stringify({
  districts: DISTRICTS, bridges: BRIDGES, services: SERVICES, gates: GATES, hidden: HIDDEN_DOORS, rooms: ROOMS,
  tiles: Array.from({length:12}, (_,y)=>Array.from({length:12}, (_,x)=>accessible(x,y))),
}, null, 1) + '\n');
