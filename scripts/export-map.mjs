import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { ROOMS, drawMap } from '../src/ui/map.mjs';
const { document } = parseHTML('<html><body></body></html>');
globalThis.document = document;
const ns = 'http://www.w3.org/2000/svg';
const root = document.createElementNS(ns, 'svg');
for (const [name, val] of Object.entries({ xmlns:ns, viewBox:'0 -38 720 496', width:'1080', height:'744' })) root.setAttribute(name,val);
drawMap(root, ROOMS.atrium.at, 'atrium', {}, () => {});
const html = root.outerHTML.replace('><g', '><rect x="0" y="-38" width="720" height="496" fill="#191a31"/><g', 1)
  .replace(/<text (?![^>]*font-family=)/g, '<text font-family="monospace" font-size="10" font-weight="bold" ')
  .replace('</svg>', '<text x="28" y="-9" fill="#f4c4bc" font-size="18" font-family="monospace">LIMINAL OS   /   THE DREAMWORLD</text><text x="28" y="444" fill="#c7bbd4" font-size="12" font-family="monospace">CLOSING SHIFT   ·   2D MAP EXPORTED FROM THE APP RENDERER</text></svg>');
fs.writeFileSync(process.argv[2] || 'preview/Mall-Map.svg',html);
