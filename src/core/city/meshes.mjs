// The four unit solids everything in the city is made of. x and z run from -0.5 to 0.5 and y from
// 0 to 1, so a solid's position is the centre of its base and its scale is its size in metres.
// Each is a flat list of triangles (nine numbers per triangle), wound counter-clockwise seen from
// outside. The window's renderer and the GLB exporter both read these, so an exported asset is
// exactly what the city draws.
function quad(out, a, b, c, d) { out.push(...a, ...b, ...c, ...a, ...c, ...d); }
function box() {
  const v = [], x = 0.5;
  quad(v, [-x, 0, x], [x, 0, x], [x, 1, x], [-x, 1, x]); quad(v, [x, 0, -x], [-x, 0, -x], [-x, 1, -x], [x, 1, -x]);
  quad(v, [x, 0, x], [x, 0, -x], [x, 1, -x], [x, 1, x]); quad(v, [-x, 0, -x], [-x, 0, x], [-x, 1, x], [-x, 1, -x]);
  quad(v, [-x, 1, x], [x, 1, x], [x, 1, -x], [-x, 1, -x]); quad(v, [-x, 0, -x], [x, 0, -x], [x, 0, x], [-x, 0, x]);
  return v;
}
function wedge() { // a gable roof: the ridge runs along x
  const v = [], x = 0.5;
  quad(v, [-x, 0, x], [x, 0, x], [x, 1, 0], [-x, 1, 0]); quad(v, [x, 0, -x], [-x, 0, -x], [-x, 1, 0], [x, 1, 0]);
  v.push(x, 0, x, x, 0, -x, x, 1, 0, -x, 0, -x, -x, 0, x, -x, 1, 0);
  quad(v, [-x, 0, -x], [x, 0, -x], [x, 0, x], [-x, 0, x]);
  return v;
}
// Corner points of an n-sided ring, clockwise seen from above so that the side faces point outwards.
function ring(n) { return Array.from({ length: n }, (_, i) => { const a = -i / n * Math.PI * 2; return [Math.round(Math.cos(a) * 5e5) / 1e6, Math.round(Math.sin(a) * 5e5) / 1e6]; }); }
function cyl(n = 8) {
  const v = [], r = ring(n);
  for (let i = 0; i < n; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n];
    quad(v, [ax, 0, az], [bx, 0, bz], [bx, 1, bz], [ax, 1, az]);
    v.push(0, 1, 0, ax, 1, az, bx, 1, bz, 0, 0, 0, bx, 0, bz, ax, 0, az);
  }
  return v;
}
function cone(n = 6) {
  const v = [], r = ring(n);
  for (let i = 0; i < n; i++) { const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n]; v.push(ax, 0, az, bx, 0, bz, 0, 1, 0, 0, 0, 0, bx, 0, bz, ax, 0, az); }
  return v;
}
export const MESH_IDS = Object.freeze(['box', 'wedge', 'cyl', 'cone']);
export const UNIT_MESHES = Object.freeze({ box: Object.freeze(box()), wedge: Object.freeze(wedge()), cyl: Object.freeze(cyl()), cone: Object.freeze(cone()) });
