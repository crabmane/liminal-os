// Which blocks of the loaded city the camera can see (M19). A block is a box on the ground; it is
// left out of a frame only when all eight of its corners lie beyond one and the same side of the
// camera's view. That test never drops a block any part of which is in view (it can keep one that
// is just out of it), so nothing visible is ever missing: the picture is the same, drawn from less.
// Pure: a matrix and boxes in, a list out.

// viewProj is the 4x4 the renderer gives the shader (column-major). box is [x0, z0, x1, z1, top, low]:
// the block's ground from (x0, z0) to (x1, z1), and how high and how low its solids reach.
// A corner counts as off a side only when it is a little beyond it (EDGE): the low-resolution
// looks snap corners to whole pixels, which can move one half a pixel inwards.
const EDGE = 1.02, LOW = -1;
export function outOfView(viewProj, box) {
  const m = viewProj, [x0, z0, x1, z1, top, low = LOW] = box;
  let left = 0, right = 0, under = 0, over = 0, near = 0, far = 0;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? x1 : x0, y = i & 2 ? top : low, z = i & 4 ? z1 : z0;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cz = m[2] * x + m[6] * y + m[10] * z + m[14], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cx + EDGE * cw < 0) left++; if (cx - EDGE * cw > 0) right++; if (cy + EDGE * cw < 0) under++; if (cy - EDGE * cw > 0) over++; if (cz + cw < 0) near++; if (cz - cw > 0) far++;
  }
  return left === 8 || right === 8 || under === 8 || over === 8 || near === 8 || far === 8;
}
// spans is world.around()'s list: [{ box, at: [first instance per mesh], n: [instances per mesh] }].
// Returns, for each mesh, the runs of instances to draw as [first, count] pairs, with neighbours in
// the buffer joined into one run, and how many blocks are in view.
export function runsInView(viewProj, spans, meshes = 4) {
  const runs = Array.from({ length: meshes }, () => []);
  let seen = 0;
  for (const s of spans) {
    if (outOfView(viewProj, s.box)) continue;
    seen++;
    for (let m = 0; m < meshes; m++) {
      if (!s.n[m]) continue;
      const list = runs[m], last = list[list.length - 1];
      if (last && last[0] + last[1] === s.at[m]) last[1] += s.n[m]; else list.push([s.at[m], s.n[m]]);
    }
  }
  return { runs, seen, total: spans.length };
}
