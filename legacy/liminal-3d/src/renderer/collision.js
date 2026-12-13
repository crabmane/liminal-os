// Pushes a circle (the player, seen from above) out of axis-aligned boxes on the XZ plane.
// boxes: [{ minX, maxX, minZ, maxZ }]. Mutates and returns pos ({ x, z }).
export function resolveCircle(pos, r, boxes) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const cx = Math.min(Math.max(pos.x, b.minX), b.maxX);
      const cz = Math.min(Math.max(pos.z, b.minZ), b.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-12) {
        const d = Math.sqrt(d2);
        pos.x += (dx / d) * (r - d);
        pos.z += (dz / d) * (r - d);
      } else {
        // Centre is inside the box: leave by the shortest side.
        const exits = [
          [pos.x - b.minX + r, -1, 0],
          [b.maxX - pos.x + r, 1, 0],
          [pos.z - b.minZ + r, 0, -1],
          [b.maxZ - pos.z + r, 0, 1],
        ].sort((a, c) => a[0] - c[0]);
        const [dist, ex, ez] = exits[0];
        pos.x += ex * dist;
        pos.z += ez * dist;
      }
    }
  }
  return pos;
}

// Which area of the world a point is in, for the HUD.
export function zoneAt(x, z) {
  if (x > -10 && x < 10 && z > -30 && z < -10) return 'NITE MART — AISLES';
  if (x > -5 && x < 5 && z > -38 && z <= -30) return 'BACK ROOM';
  if (x >= 5 && x < 18 && z > -35.6 && z < -33.2) return 'SERVICE CORRIDOR';
  if (x >= 18 && x < 28 && z > -40 && z < -29) return 'OFFICE';
  if (x >= 28 && x < 44 && z > -46 && z < -24) return 'WAREHOUSE';
  if (z > 13) return 'PROJECT ROW';
  return 'FORECOURT';
}
