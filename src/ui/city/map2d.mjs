// The city drawn flat, from above, on an ordinary 2D canvas. It is the minimap, the world map and
// the whole city view on a device without WebGL2 (a Raspberry Pi with the graphics card off).
import { CHUNK, ROAD, DISTRICTS, district, districtBounds, opensOf } from '../../core/city/index.mjs';
import { chunkOf } from './world.mjs';

const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
const ROADC = '#22252b', BLOCKC = '#4a4b50', EMPTY = '#5d6068';

// view: { x, z } centre in metres, scale in pixels per metre. north is up.
// overlay (scenes.mjs) colours the buildings its question concerns and greys the rest.
// monorail is { z, stops: [x, ...] }: the line, drawn over the street it runs above.
export function drawMap(ctx, w, h, world, view, { player = null, labels = false, selected = null, overlay = null, monorail = null } = {}) {
  ctx.fillStyle = '#14161c'; ctx.fillRect(0, 0, w, h);
  if (!world.ready) return;
  const sx = (x) => (x - view.x) * view.scale + w / 2, sz = (z) => (z - view.z) * view.scale + h / 2;
  const half = [w / 2 / view.scale, h / 2 / view.scale];
  const c0 = [chunkOf(view.x - half[0]), chunkOf(view.z - half[1])], c1 = [chunkOf(view.x + half[0]), chunkOf(view.z + half[1])];
  if ((c1[0] - c0[0] + 1) * (c1[1] - c0[1] + 1) > 900) return; // zoomed out past what is worth drawing
  for (let cz = c0[1]; cz <= c1[1]; cz++) for (let cx = c0[0]; cx <= c1[0]; cx++) {
    const block = world.block(cx, cz), d = district(block.districtId), x = sx(cx * CHUNK), z = sz(cz * CHUNK), s = CHUNK * view.scale;
    ctx.fillStyle = ROADC; ctx.fillRect(x, z, s + 1, s + 1);
    ctx.fillStyle = block.pattern === 'park' ? '#2f5238' : d ? d.ground : BLOCKC;
    ctx.fillRect(x + ROAD * view.scale, z + ROAD * view.scale, (CHUNK - ROAD) * view.scale, (CHUNK - ROAD) * view.scale);
    for (const b of block.buildings) {
      const opens = opensOf(b);
      const tint = overlay?.entries.get(b.id)?.color ?? null;
      ctx.fillStyle = b.id === selected ? '#ffffff' : tint ?? (overlay ? '#3b3e46' : opens ? (d ? d.color : '#9fb3e8') : EMPTY);
      ctx.fillRect(sx(b.x), sz(b.z), Math.max(1, b.w * view.scale), Math.max(1, b.d * view.scale));
    }
  }
  if (monorail) {
    const z = sz(monorail.z);
    if (z > -4 && z < h + 4) { ctx.fillStyle = '#c9a7ff'; ctx.fillRect(0, z - 1, w, 2); for (const x of monorail.stops) ctx.fillRect(sx(x) - 3, z - 3, 6, 6); }
  }
  if (labels) {
    ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const d of DISTRICTS) {
      const b = districtBounds(d.grid), x = sx((b.x0 + b.x1) / 2), z = sz((b.z0 + b.z1) / 2);
      if (x < -80 || z < -20 || x > w + 80 || z > h + 20) continue;
      ctx.strokeStyle = d.color; ctx.lineWidth = 1; ctx.strokeRect(sx(b.x0) + 0.5, sz(b.z0) + 0.5, (b.x1 - b.x0) * view.scale, (b.z1 - b.z0) * view.scale);
      ctx.fillStyle = 'rgba(10,12,18,.78)'; const tw = ctx.measureText(d.name).width + 10; ctx.fillRect(x - tw / 2, z - 9, tw, 18);
      ctx.fillStyle = '#f4f1e6'; ctx.fillText(d.name, x, z);
    }
  }
  if (player) {
    const x = sx(player.x), z = sz(player.z), a = player.yaw;
    ctx.fillStyle = '#ffe7a8'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(a) * 7, z - Math.cos(a) * 7);
    ctx.lineTo(x + Math.sin(a + 2.5) * 5, z - Math.cos(a + 2.5) * 5);
    ctx.lineTo(x + Math.sin(a - 2.5) * 5, z - Math.cos(a - 2.5) * 5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}
export { css };
