// The solids of the Cinematic look (glsl.mjs): what every surface is made of, into three pictures: colour
// and hollow light; normal and roughness; light of its own and what class of surface it is.
struct Frame {
  view_proj: mat4x4f, jittered: mat4x4f, inverse: mat4x4f, last: mat4x4f, shadow_at: array<mat4x4f, 3>, shadow_size: array<vec4f, 3>, mats: array<vec4f, 40>, fronts: array<vec4f, 40>,
  eye: vec3f, time: f32, forward: vec3f, ortho: f32, pixel: vec2f, frame: f32, has_last: f32, jitter: vec2f, frame_no: f32, still: f32, night: f32, wet: f32, snow: f32, indoor: f32,
  sun: vec3f, sky_night: f32, moon: vec3f, cloud: f32, sun_power: vec3f, mist: f32, sun_light: vec3f, mist_sky: f32, sky_top: vec3f, fog_far: f32, below: vec3f, contact: f32, haze: vec3f, softness: f32, drift: vec2f, haze_amount: vec2f,
  dir: vec3f, cascades: f32, light: vec3f, taps: f32, haze_light: vec3f, haze_steps: f32, haze_sky: vec3f, near_lamps: f32, ground: vec3f, mirror: f32, room: vec3f, hollow_steps: f32, room_light: vec3f, hollow_scale: f32, room_wall: vec3f, pano_max: f32,
  height_at: vec4f, drop_tint: vec3f, drop_solid: f32, grade: vec3f, film_night: f32, meter: vec3f, height_top: f32,
}
// What changes from one pass to the next: a matrix, and four numbers of its own.
struct Turn { m: mat4x4f, a: vec4f }
@group(0) @binding(0) var<uniform> u: Frame;
@group(0) @binding(1) var<uniform> t: Turn;
@group(0) @binding(2) var clamped: sampler;
@group(0) @binding(3) var wrapped: sampler; // a panorama meets itself at the back
@group(0) @binding(4) var tiled: sampler;
@group(0) @binding(6) var color_map: texture_2d_array<f32>;
@group(0) @binding(7) var detail_map: texture_2d_array<f32>;

// The instance is the plain renderer's own 14 numbers. tint.w: -1 the instance's colour and material; -2
// the same, and tint.rgb says which axes are drawn in for a bevelled edge; 0 and up a fixed material with
// the colour tint.rgb; 100 a leaf card, whose place on the card is tint.rg.
struct Corner { @location(0) at: vec3f, @location(5) tint: vec4f, @location(6) nrm: vec3f, @location(1) pos: vec3f, @location(2) size: vec3f, @location(3) color: vec4f, @location(4) param: vec4f }
struct Stood { world: vec3f, local: vec3f, wn: vec3f, ln: vec3f, turn: vec2f }
fn tilt(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
fn stand(i: Corner) -> Stood {
  var p = i.at * i.size; var n = i.nrm;
  if (i.tint.w < -1.5) { let b = min(0.05, 0.16 * min(i.size.x, min(i.size.y, i.size.z))); p -= sign(i.at - vec3f(0.0, 0.5, 0.0)) * i.tint.rgb * b; }
  else { n = normalize(n / max(abs(i.size), vec3f(1e-4))); }
  // A limb turns about its top: param.y is the angle at the hip or shoulder, param.z at the knee or elbow.
  if (i32(i.param.x + 0.5) == 5) {
    let up = vec3f(0.0, i.size.y, 0.0); var q = p - up; let mid = -i.size.y * 0.5;
    if (i.param.z != 0.0 && q.y < mid) { let k = vec3f(0.0, mid, 0.0); q = tilt(q - k, i.param.z) + k; n = tilt(n, i.param.z); }
    p = tilt(q, i.param.y) + up; n = tilt(n, i.param.y);
  }
  let c = cos(i.color.a); let s = sin(i.color.a);
  var w = vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + i.pos;
  // Leaves and grass move with the air, more the higher they stand on the plant.
  if (i.tint.w > 99.0) { let k = i.at.y * i.at.y * min(i.size.y * 0.02, 0.16); let m = k * vec2f(sin(u.time * 1.3 + i.pos.x * 0.7 + w.y * 0.6), cos(u.time * 1.1 + i.pos.z * 0.6 + w.y * 0.5)) + k * 0.35 * sin(u.time * 4.1 + i.at.xz * 23.0); w += vec3f(m.x, 0.0, m.y); }
  return Stood(w, p, vec3f(c * n.x + s * n.z, n.y, -s * n.x + c * n.z), n, vec2f(c, s));
}
// The matrices keep WebGL's depth range; the picture keeps WebGL's first row.
fn place(m: mat4x4f, w: vec3f) -> vec4f { let c = m * vec4f(w, 1.0); return vec4f(c.x, -c.y, (c.z + c.w) * 0.5, c.w); }
struct Shade { @builtin(position) at: vec4f, @location(0) leaf: vec3f }
@vertex fn depth_vs(i: Corner) -> Shade { return Shade(place(t.m, stand(i).world), vec3f(i.tint.rg, i.tint.w)); }
@fragment fn depth_fs(i: Shade) { if (i.leaf.z > 99.0 && textureSampleLevel(color_map, tiled, i.leaf.xy, i32(u.mats[8].x), 1.0).a < 0.45) { discard; } }

struct Solid { @builtin(position) at: vec4f, @location(0) world: vec3f, @location(1) local: vec3f, @location(2) n: vec3f, @location(3) ln: vec3f, @location(4) color: vec3f, @location(5) tint: vec4f, @location(6) @interpolate(flat) param: vec4f, @location(7) @interpolate(flat) size: vec3f, @location(8) @interpolate(flat) turn: vec2f }
@vertex fn solid_vs(i: Corner) -> Solid { let s = stand(i); return Solid(place(u.jittered, s.world), s.world, s.local, s.wn, s.ln, i.color.rgb, i.tint, i.param, i.size, s.turn); }

fn lin(c: vec3f) -> vec3f { return pow(max(c, vec3f(0.0)), vec3f(2.2)); }
fn to_world(n: vec3f, k: vec2f) -> vec3f { return vec3f(k.x * n.x + k.y * n.z, n.y, -k.y * n.x + k.x * n.z); }
fn drift_noise(p: vec2f) -> f32 { let i = vec2i(floor(p)); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2i(1, 0)), f.x), mix(h21(i + vec2i(0, 1)), h21(i + vec2i(1, 1)), f.x), f.y); }
fn band(x: f32, a: f32, b: f32, w: f32) -> f32 { return ease(a - w, a + w, x) * (1.0 - ease(b - w, b + w, x)); }
struct Out { col: vec3f, n: vec3f, rough: f32, hollow: f32, glow: vec3f, cls: f32 }
fn color_at(m: vec2f, layer: f32) -> vec4f { return textureSample(color_map, tiled, m, i32(layer + 0.5)); }
fn detail_at(m: vec2f, layer: f32) -> vec4f { return textureSample(detail_map, tiled, m, i32(layer + 0.5)); }

// One layer of the baked surfaces on a wall or a floor whose own axes are x and y.
fn surface(old: Out, mat: i32, m: vec2f, x: vec3f, y: vec3f, n: vec3f, strength: f32) -> Out {
  var o = old; let k = u.mats[mat]; o.cls = k.w; o.n = n;
  if (k.x < 0.0) { o.rough = k.z; return o; }
  let a = color_at(m / k.y, k.x); let d = detail_at(m / k.y, k.x);
  o.col *= mix(vec3f(1.0), a.rgb * 2.0, strength); let g = d.xy * 2.0 - 1.0; let up = sqrt(max(0.0, 1.0 - dot(g, g)));
  o.n = normalize(x * g.x * strength + y * g.y * strength + n * max(up, 0.05)); o.rough = clamp(d.z * k.z, 0.03, 1.0); o.hollow *= mix(1.0, d.w, strength); return o;
}
fn bx(q: vec2f, x0: f32, x1: f32, y0: f32, y1: f32) -> f32 { return step(x0, q.x) * step(q.x, x1) * step(y0, q.y) * step(q.y, y1); }
// Something standing in a room, seen flat from the street: a desk and its screen, a plant, shelves with
// goods, a cabinet, a table with boxes, a hanging lamp. rgb and cover; a lamp's cover is above one.
fn thing(at: vec2f, w: f32, r: f32, top: f32, shop: bool) -> vec4f {
  let q = vec2f(at.x - w * (0.35 + 0.3 * fract(r * 9.7)), at.y); let k = i32(floor(r * 4.0)); let dark = vec3f(0.045, 0.043, 0.042); let wood = vec3f(0.23, 0.14, 0.085);
  if (shop) {
    if (k < 2) {
      let y = wrap(q.y, 0.48); let c = vec2i(i32(floor(q.x / 0.17)), i32(floor(q.y / 0.48))); let hh = h21(c + vec2i(i32(r * 991.0), 7));
      let g = mix(mix(vec3f(0.34, 0.15, 0.11), vec3f(0.13, 0.21, 0.25), step(0.35, hh)), vec3f(0.46, 0.41, 0.31), step(0.7, hh)) * (0.6 + 0.7 * h21(c + vec2i(19, 3)));
      let item = step(0.05, y) * step(y, 0.16 + 0.24 * h21(c + vec2i(3, i32(r * 77.0)))) * step(0.015, wrap(q.x, 0.17));
      return vec4f(mix(mix(vec3f(0.34, 0.31, 0.27), dark, step(y, 0.035) * 0.4), g, item), bx(q, -1.3, 1.3, 0.0, 1.95));
    }
    let a = bx(q, -0.9, 0.9, 0.72, 0.80) + bx(q, -0.8, -0.72, 0.0, 0.72) + bx(q, 0.72, 0.8, 0.0, 0.72); let b = bx(q, -0.6, -0.2, 0.8, 1.12) + bx(q, -0.1, 0.18, 0.8, 1.38) + bx(q, 0.3, 0.62, 0.8, 1.02);
    if (b > 0.5) { return vec4f(mix(vec3f(0.6, 0.55, 0.42), vec3f(0.42, 0.16, 0.14), step(0.0, q.x)), 1.0); } return vec4f(wood, sat(a));
  }
  if (k == 0) { let a = bx(q, -0.8, 0.8, 0.70, 0.76) + bx(q, -0.76, -0.70, 0.0, 0.7) + bx(q, 0.70, 0.76, 0.0, 0.7); let scr = bx(q, -0.42, 0.14, 0.86, 1.20) + bx(q, -0.17, -0.11, 0.76, 0.86); if (scr > 0.5) { return vec4f(dark, 1.0); } return vec4f(wood, sat(a)); }
  if (k == 1) { let l = q - vec2f(0.0, 0.98); let leaf = step(length(l * vec2f(1.0, 0.78)) + 0.14 * sin(atan2(l.y, l.x) * 9.0 + r * 20.0) * step(0.1, length(l)), 0.46); if (bx(q, -0.17, 0.17, 0.0, 0.38) > 0.5) { return vec4f(0.36, 0.34, 0.32, 1.0); } return vec4f(vec3f(0.06, 0.13, 0.05) * (0.7 + 0.6 * h21(vec2i(q * 24.0))), leaf); }
  if (k == 2) { let y = wrap(q.y, 0.42); return vec4f(vec3f(0.40, 0.39, 0.37) * (1.0 - 0.45 * step(y, 0.02) - 0.35 * bx(vec2f(q.x, y), -0.09, 0.09, 0.27, 0.30)), bx(q, -0.55, 0.55, 0.0, 1.25)); }
  let l = q - vec2f(0.0, top - 0.95); let hood = step(abs(l.x), 0.24 - 0.10 * sat(l.y / 0.2)) * step(0.0, l.y) * step(l.y, 0.22); if (hood > 0.5) { return vec4f(1.0, 0.86, 0.62, 2.0); } return vec4f(dark, step(abs(q.x), 0.012) * step(0.0, l.y));
}
fn not_zero(v: f32) -> f32 { return select(min(v, -1e-4), v, v > 0.0); }
// The front of a building: windows set back into the wall, frames, panes that are each a little out of
// true, and a room behind every pane whose lamp is on or off. p is metres from the left edge and from the
// ground, v the way to the eye along (right, up, out). The share of lit windows is the building's own
// (real activity, or the look's quiet share): nothing here decides it.
fn facade(old: Out, i: Solid, p: vec2f, width: f32, v: vec3f, T: vec3f, B: vec3f, N: vec3f, wall: vec3f, side: f32) -> Out {
  var o = old;
  let style = i32(i.param.w + 0.5); let A = u.fronts[style * 2]; let C = u.fronts[style * 2 + 1]; // A: cell width, open share, sill, head (parts of a floor); C: recess, wall material, bars, shop front
  let fh = i.size.y / max(1.0, floor(i.size.y / 4.0 + 0.5)); let fl = floor(p.y / fh);
  let shop = C.w > 0.5 && fl < 0.5 && i.world.y - p.y < 1.0; let cw = width / max(1.0, floor(width / select(A.x, max(A.x, 4.0), shop) + 0.5)); let ci = floor(p.x / cw); let f = vec2f(p.x / cw - ci, p.y / fh - fl);
  let open = select(A.y, 0.86, shop); let sill = select(A.z, 0.10, shop); let head = select(A.w, 0.80, shop); let recess = C.x; let lo = vec2f(0.5 - open * 0.5, sill); let hi = vec2f(0.5 + open * 0.5, head); let sz = vec2f(cw, fh);
  let id = vec2i(i32(ci) + i32(side) * 137, i32(fl)); let n = i.param.z * 997.0; let key = id + vec2i(i32(n) * 31, i32(n) * 17);
  let px = max(fwidth(p.x) / cw, fwidth(p.y) / fh); let far = ease(0.16, 0.55, px);
  o.col = wall; o = surface(o, i32(C.y + 0.5), p + vec2f(side * 3.7, 0.0), T, B, N, 1.0);
  // Weather on the wall: soot under the sills, damp at the foot, and a slow change of tone over the whole front.
  let drip = drift_noise(vec2f(p.x * 2.3 + n, p.y * 0.16)); o.col *= 0.86 + 0.24 * drift_noise(vec2f(p.x * 0.11 + n, p.y * 0.09)); o.col *= 1.0 - 0.20 * ease(0.45, 0.95, drip) * ease(0.0, 0.35, select(0.3, 1.0 - f.y / max(sill, 0.01), f.y < sill));
  o.col *= mix(0.72, 1.0, ease(0.0, 1.6, p.y));
  let e = min(f - lo, hi - f) * sz; let inside = min(e.x, e.y);
  // A reveal of paler trim round the opening, then the opening itself.
  if (!shop && C.z < 1.5) { let trim = ease(-0.16, -0.15, inside) * (1.0 - ease(-0.004, 0.004, inside)); o.col = mix(o.col, wall * 1.18, trim * 0.55); if (f.y < lo.y && f.y > lo.y - 0.09 / fh * 1.6 && f.x > lo.x - 0.03 && f.x < hi.x + 0.03) { o.col = mix(o.col, wall * 1.22, 0.7); o.n = normalize(N + B * 0.55); } }
  let seen = ease(-px * 0.5, px * 0.5, min(f.x - lo.x, min(hi.x - f.x, min(f.y - lo.y, hi.y - f.y))));
  if (seen <= 0.001) { return o; }
  var w: Out; w.hollow = 1.0; w.glow = vec3f(0.0); w.cls = 5.0;
  let lit = h21(key + vec2i(3, 5)) < i.param.y; let boards = style == 16 && h21(key + vec2i(9, 1)) < 0.42;
  // Through the depth of the wall: does the eye's line meet a side of the opening before the glass?
  let in0 = (f - lo) * sz; let in1 = (hi - lo) * sz; let vz = max(v.z, 0.02); let go = -v.xy / vz;
  var tx = 1e3; if (go.x > 0.0) { tx = (in1.x - in0.x) / go.x; } else if (go.x < 0.0) { tx = -in0.x / go.x; }
  var ty = 1e3; if (go.y > 0.0) { ty = (in1.y - in0.y) / go.y; } else if (go.y < 0.0) { ty = -in0.y / go.y; }
  let tr = min(tx, ty); let g = in0 + go * recess;
  if (tr < recess && far < 0.6) {
    w.col = wall * select(0.8, 1.05, tx >= ty && go.y < 0.0); w.n = select(select(B, -B, go.y > 0.0), select(T, -T, go.x > 0.0), tx < ty); w.rough = 0.85; w.hollow = mix(0.42, 0.92, 1.0 - tr / recess); w.cls = 0.0;
  } else {
    let gu = g / in1; let bars = C.z; let fr = min(g, in1 - g); var frame = min(fr.x, fr.y); let home = style == 10 || style == 11;
    if (bars > 0.5) { let nb = vec2f(select(2.0, 4.0, bars > 1.5), select(select(1.0, 2.0, home), 4.0, bars > 1.5)); let m = abs(fract(gu * nb + 0.5) - 0.5) / nb * in1; if (gu.x > 0.02 && gu.x < 0.98) { frame = min(frame, m.x + 0.024); } if (nb.y > 1.5 && gu.y > 0.02 && gu.y < 0.98) { frame = min(frame, m.y + 0.024); } }
    let is_frame = (1.0 - ease(0.045, 0.052, frame)) * (1.0 - far);
    let pk = key * 7 + vec2i(floor(gu * vec2f(select(max(1.0, bars + 1.0), 4.0, bars > 1.5), select(1.0, 4.0, bars > 1.5))));
    let lean = (vec2f(h21(pk), h21(pk + vec2i(19, 3))) - 0.5) * 0.016 + (vec2f(drift_noise(g * 1.6 + n), drift_noise(g * 1.6 + n + 40.0)) - 0.5) * 0.010;
    // The room behind the glass: a box a cell wide, met by the eye's line.
    let depth = select(3.6 + 2.4 * h21(key + vec2i(1, 77)), 6.0, shop); let d = normalize(vec3f(-v.xy, -vz)); let r0 = vec3f(f.x * cw + go.x * recess, f.y * fh + go.y * recess, 0.0);
    let tt = vec3f(select(-r0.x, cw - r0.x, d.x > 0.0) / not_zero(d.x), select(-(r0.y - 0.1), fh - 0.35 - r0.y, d.y > 0.0) / not_zero(d.y), -depth / d.z); let th = min(tt.x, min(tt.y, tt.z)); var hit = r0 + d * th; hit.z = -hit.z;
    let hue = h21(key + vec2i(23, 11)); var room = mix(vec3f(0.62, 0.56, 0.47), vec3f(0.48, 0.53, 0.57), step(0.55, hue)); var tone = 1.0; var lamp_glow = vec3f(0.0);
    if (th == tt.z) {
      let pic = band(fract(hit.x * 0.7 + hue), 0.2, 0.75, 0.01) * band(hit.y, 1.5, 2.4, 0.01); room = mix(room, mix(vec3f(0.16, 0.20, 0.26), vec3f(0.5, 0.3, 0.2), h21(key + vec2i(5, 5))), pic * 0.8);
      let desk = step(hit.y, 0.9 + 0.7 * step(0.6, fract(hit.x * 0.37 + hue))) * step(0.25, fract(hit.x * 0.31 + hue * 3.0)); room = mix(room, vec3f(0.10, 0.09, 0.08), desk * 0.85); tone = 0.75;
    } else if (th == tt.y) {
      if (d.y > 0.0) { room = vec3f(0.72); if (lit) { lamp_glow = vec3f(6.0) * band(fract(hit.x / cw * 2.0), 0.25, 0.75, 0.02) * band(fract(hit.z * 0.55), 0.36, 0.62, 0.02); } } else { room = mix(vec3f(0.20, 0.15, 0.11), vec3f(0.20, 0.22, 0.25), step(0.5, hue)); }
    } else { tone = 0.86; }
    let lamp = mix(vec3f(1.0, 0.72, 0.42), vec3f(0.78, 0.90, 1.0), step(select(0.66, 0.35, shop), h21(key * 3 + vec2i(7, 2)))); let on = select(vec3f(0.0), lamp, lit); let day = 1.0 - u.night;
    let away = hit - vec3f(cw * 0.5, fh * 0.8, depth * 0.45); var inner = lin(room) * tone * (select(1.5, 1.7, shop) * on / (1.0 + 0.10 * dot(away, away)) + vec3f(0.20, 0.22, 0.25) * day * exp(-hit.z * 0.55) * 2.2 + 0.004) + lamp_glow * on;
    // Two rows of things stand in the room, one behind the other.
    if (far < 0.7) { for (var k = 1; k >= 0; k--) {
      let zq = depth * select(0.60, 0.24, k == 0); let tq = zq / max(-d.z, 1e-3); let rr = h21(key * (3 + k) + vec2i(41, 17 + k));
      if (tq < th && rr < 0.93) {
        let hp = r0 + d * tq; let s = thing(vec2f(hp.x, hp.y - 0.12), cw, rr / 0.93, fh - 0.35, shop); let off = hp - vec3f(cw * 0.5, fh * 0.8, -depth * 0.45);
        if (s.a > 1.5) { inner = select(s.rgb * 0.16 * day + 0.004, lamp * vec3f(4.2, 3.4, 2.4), lit); } else if (s.a > 0.5) { inner = s.rgb * (select(1.4, 2.2, shop) * on / (1.0 + 0.10 * dot(off, off)) + vec3f(0.24, 0.26, 0.29) * day * exp(-zq * 0.35) * 2.4 + 0.003); }
      }
    } }
    // Blinds and curtains, by the pane's own number.
    let blind = h21(key + vec2i(61, 8));
    if (!shop && style != 16) {
      if (blind < 0.26) { if (gu.y > 1.0 - (0.15 + 0.6 * h21(key + vec2i(8, 61)))) { inner = lin(vec3f(0.78, 0.75, 0.68)) * (0.6 + 0.4 * ease(0.1, 0.5, fract(g.y * 9.0))) * (0.55 * on + 0.34 * day); } }
      else if (blind < 0.50 && min(gu.x, 1.0 - gu.x) < 0.22) { inner = lin(mix(vec3f(0.62, 0.55, 0.46), vec3f(0.36, 0.42, 0.50), step(0.5, hue))) * (0.6 + 0.4 * sin(g.x * 46.0)) * (0.7 * on + 0.30 * day); }
    }
    w.glow = inner * select(0.8, 0.55, bars < 0.5) * mix(1.0, 0.75, far); w.col = vec3f(0.02); w.n = normalize(N + T * lean.x + B * lean.y); w.rough = 0.035 + 0.05 * drift_noise(g * 3.0 + n);
    if (boards) { w.glow = vec3f(0.0); w.col = lin(vec3f(0.42, 0.34, 0.25)) * (0.7 + 0.5 * h21(vec2i(i32(g.y * 5.0), id.x + id.y * 7))); w.n = N; w.rough = 0.9; w.cls = 0.0; }
    else if (is_frame > 0.01) { w.col = mix(w.col, select(vec3f(0.035, 0.038, 0.042), vec3f(0.55, 0.54, 0.50), home || style == 3), is_frame); w.glow *= 1.0 - is_frame; w.rough = mix(w.rough, 0.42, is_frame); w.cls = select(5.0, 0.0, is_frame > 0.5); w.n = normalize(mix(w.n, N, is_frame)); }
    w.hollow = mix(0.55, 1.0, ease(0.0, 0.35, min(fr.x, min(fr.y, in1.y - g.y))));
  }
  o.col = mix(o.col, w.col, seen); o.glow = w.glow * seen; o.n = normalize(mix(o.n, w.n, seen)); o.rough = mix(o.rough, w.rough, seen); o.hollow = mix(o.hollow, w.hollow, seen); if (seen > 0.5) { o.cls = w.cls; }
  return o;
}
// Two streets run along the west and north edge of every block: marks, wheel tracks, patches, manholes.
fn street(old: Out, at: vec2f) -> Out {
  var o = old; let m = wrap2(at, 64.0); let ns = m.x < 8.0; let ew = m.y < 8.0; let across = select(m.y, m.x, ns) - 4.0; let along = select(m.x, m.y, ns); let worn = 0.55 + 0.45 * detail_at(at / 7.3, u.mats[1].x).z;
  o.col *= 0.78 + 0.5 * drift_noise(at * 0.21); let off = (abs(abs(across) - 2.0) - 0.78) * 2.4; let track = exp(-off * off); o.col *= 1.0 - 0.20 * track; o.rough -= 0.10 * track;
  let cell = at / vec2f(9.0, 13.0); if (h21(vec2i(floor(cell)) + vec2i(11, 5)) < 0.16) { let q = abs(fract(cell) - 0.5); if (q.x < 0.22 && q.y < 0.30) { o.col *= 0.62; o.rough += 0.04; } }
  if (ns && ew) { return o; }
  let w = max(fwidth(across), 0.006); let run = along - 8.0; let near = select(-across, across, ns);
  var paint = band(abs(across), -1.0, 0.065, w) * step(0.42, fract(run / 6.0)) * step(6.4, run) * step(run, 53.0);
  paint = max(paint, band(abs(across), 3.52, 3.62, w) * step(3.4, run) * step(run, 52.6));
  paint = max(paint, step(0.0, near) * step(abs(across), 3.5) * band(run, 5.3, 5.75, w)); paint = max(paint, step(near, 0.0) * step(abs(across), 3.5) * band(run, 53.6, 54.05, w));
  paint *= mix(0.25, 1.0, ease(0.30, 0.62, worn + 0.25 * (color_at(at / 1.9, u.mats[11].x).r - 0.5))) * (1.0 - 0.45 * track);
  o.col = mix(o.col, vec3f(0.62, 0.60, 0.54), paint * 0.9); o.rough = mix(o.rough, 0.55, paint);
  let cover = length(vec2f(across - 1.9, wrap(run, 26.0) - 13.0)); if (cover < 0.34) { let ring = ease(0.34, 0.32, cover) * (1.0 - ease(0.30, 0.28, cover)); o.col = vec3f(0.055) * (1.0 - 0.5 * ring) * (0.7 + 0.5 * step(0.5, fract(across * 12.0)) * step(0.5, fract(run * 12.0))); o.rough = 0.45; o.cls = 1.0; }
  return o;
}
struct Made { @location(0) color: vec4f, @location(1) normal: vec4f, @location(2) glow: vec4f }
@fragment fn solid_fs(i: Solid, @builtin(front_facing) front: bool) -> Made {
  let turned = select(1.0, -1.0, !front && i.tint.w < 99.0); let N = normalize(i.n) * turned; let LN = normalize(i.ln) * turned; let V = normalize(u.eye - i.world); let own = i.tint.w >= 0.0 && i.tint.w < 99.0;
  let kind = i32(i.param.x + 0.5); let mat = i32(select(i.param.w, i.tint.w, own) + 0.5); let ground_at = i.world.xz;
  var o = Out(lin(select(i.color, i.tint.rgb, own)), N, 0.7, 1.0, vec3f(0.0), 0.0);
  if (i.tint.w > 99.0) { // a leaf card, or a blade of grass
    let a = color_at(i.tint.xy, u.mats[8].x); let card = i.tint.w < 100.5; if (card && a.a < 0.45) { discard; }
    o.col = lin(i.color) * select(vec3f(1.05, 1.0, 0.8) * (0.35 + 1.3 * i.tint.y), a.rgb * 2.0, card) * i.tint.z * 1.15; o.rough = 0.55; o.hollow = mix(0.45, 1.0, sat(i.tint.z)); o.cls = 2.0;
  } else if (kind == 1 && abs(LN.y) < 0.5) {
    let s = abs(LN.x) > abs(LN.z); let lt = select(vec3f(sign(LN.z), 0.0, 0.0), vec3f(0.0, 0.0, -sign(LN.x)), s); let width = select(i.size.x, i.size.z, s); let T = to_world(lt, i.turn); let B = vec3f(0.0, 1.0, 0.0);
    let side = select(select(4.0, 3.0, LN.z > 0.0), select(2.0, 1.0, LN.x > 0.0), s);
    o = facade(o, i, vec2f(dot(i.local, lt) + width * 0.5, i.local.y), width, vec3f(dot(V, T), dot(V, B), dot(V, N)), T, B, N, o.col, side);
  } else if (kind == 3 || mat == 19) { // lit: lamps, signs and screens
    let c = o.col; let is_sign = min(i.size.x, i.size.z) < 0.3 && max(i.size.x, i.size.z) > 0.35 && i.size.y < 1.8; let m = select(i.local.xy, i.local.zy, abs(LN.x) > abs(LN.z)); let day = mix(1.0, 0.75, u.night);
    let e = vec2f(0.5 * max(i.size.x, i.size.z) - abs(m.x), min(m.y, i.size.y - m.y)); let rim = min(e.x, e.y);
    o.glow = c * select(3.4, 2.4, is_sign) * day; o.col = c * 0.3; o.rough = 0.25; if (own || kind != 3) { o.glow *= mix(0.10, 1.0, u.night); }
    if (mat == 27) { let row = floor(m.y * 34.0); let on = step(0.38, h21(vec2i(i32(floor(m.x * 26.0 + floor(u.time * 0.7) * step(0.93, h21(vec2i(i32(row), 3))))), i32(row)))); let words = on * step(0.30, fract(m.y * 34.0)) * step(fract(row / 9.0), 0.62); o.glow = c * ease(0.015, 0.03, rim) * (0.16 + 1.9 * words) * day; o.col = vec3f(0.01); o.rough = 0.08; o.cls = 5.0; }
    else if (is_sign) { o.glow *= mix(0.35, 1.0, ease(0.02, 0.10, rim)) * (0.82 + 0.18 * step(0.12, fract(m.x))); }
  } else if (kind == 4 || mat == 18) { // water
    var g = vec2f(0.0); for (var k = 0; k < 4; k++) { let a = f32(k) * 2.4 + 0.6; let d = vec2f(cos(a), sin(a)); g += d * cos(dot(d, ground_at) * 2.2 * pow(1.8, f32(k)) + u.time * (1.2 + 0.5 * f32(k))) * 0.035; }
    o.n = normalize(N + vec3f(g.x, 0.0, g.y) * step(0.5, LN.y)); o.col *= 0.35; o.rough = 0.04; o.cls = 5.0;
  } else {
    let an = abs(LN); let ground = an.y > an.x && an.y > an.z; let large = i.size.x > 6.0 || i.size.z > 6.0; var T = to_world(vec3f(1.0, 0.0, 0.0), i.turn); var B = vec3f(0.0, 1.0, 0.0); var m = i.local.xy; var across = mat == 7 && i.size.x > i.size.y;
    if (ground && large) { T = vec3f(1.0, 0.0, 0.0); B = vec3f(0.0, 0.0, 1.0); m = ground_at; across = false; }
    else if (ground) { B = to_world(vec3f(0.0, 0.0, 1.0), i.turn); m = i.local.xz; across = i.size.x > i.size.z; }
    else if (an.x > an.z) { T = to_world(vec3f(0.0, 0.0, 1.0), i.turn); m = i.local.zy; across = mat == 7 && i.size.z > i.size.y; }
    if (across) { m = m.yx; let s = T; T = B; B = s; }
    let small = ease(0.10, 0.6, max(i.size.x, max(i.size.y, i.size.z)));
    if (mat == 0) { o.rough = 0.58; o.col *= mix(1.0, color_at(m / 1.7, u.mats[4].x).r * 2.0, 0.35 * small); } else { o = surface(o, mat, m, T, B, N, small); }
    if (kind == 2 && ground) { o = street(o, ground_at); }
    if (mat == 31) { let worn = 0.6 * drift_noise(ground_at * 1.7) + 0.4 * color_at(ground_at / 1.9, u.mats[11].x).r; let tar = detail_at(ground_at / u.mats[11].y, u.mats[11].x); o.col = mix(vec3f(0.045), vec3f(0.60, 0.585, 0.54) * (0.8 + 0.4 * drift_noise(ground_at * 7.0)), ease(0.24, 0.44, worn)); o.n = normalize(N + vec3f(tar.x - 0.5, 0.0, tar.y - 0.5) * 0.7); o.rough = 0.66; }
    if (mat == 10 && ground && u.indoor < 0.5) { // the sidewalk's kerb: a strip of paler stone along the block's edge
      let e = wrap2(ground_at, 64.0); let d = min(min(e.x - 8.0, e.y - 8.0), min(64.0 - e.x, 64.0 - e.y)); if (d < 0.32 && i.world.y < 0.3 && i.world.y > 0.1) { let j = ease(0.006, 0.014, abs(fract((e.x + e.y) * 0.8) - 0.5) * 1.25); o.col = lin(vec3f(0.52, 0.51, 0.49)) * (0.65 + 0.35 * j) * (0.85 + 0.3 * drift_noise(ground_at * 3.0)); o.rough = 0.72; o.n = N; }
    }
  }
  // Rain darkens what is rough and lies in the hollows of the ground; snow settles on what faces up.
  if (u.indoor < 0.5) {
    if (u.wet > 0.001 && o.cls != 5.0) {
      let up = ease(0.3, 0.9, o.n.y); let pud = ease(0.47, 0.60, 0.55 * drift_noise(ground_at * 0.23) + 0.30 * drift_noise(ground_at * 0.71 + 9.0) + 0.15 * drift_noise(ground_at * 2.3)) * step(0.8, N.y) * step(i.world.y, 0.7) * step(o.cls, 1.5);
      let w = u.wet * mix(0.45, 1.0, up); o.col *= mix(1.0, 0.55, w * sat(o.rough * 1.4 - 0.3)); o.rough = mix(o.rough, o.rough * 0.42, w);
      if (pud > 0.0) { let k = pud * u.wet; let rp = ground_at * 3.0; let rc = vec2i(floor(rp)); let ph = fract(u.time * 1.3 + h21(rc)); let ro = fract(rp) - 0.5 - (vec2f(h21(rc + 3), h21(rc + 7)) - 0.5) * 0.4; let rl = length(ro); let rw = sin((rl - ph * 0.5) * 50.0) * exp(-abs(rl - ph * 0.5) * 22.0) * (1.0 - ph) * 0.22; o.n = normalize(mix(o.n, normalize(N + vec3f(ro.x, 0.0, ro.y) / max(rl, 0.02) * rw), k)); o.rough = mix(o.rough, 0.03, k); o.col *= mix(1.0, 0.7, k); o.hollow = mix(o.hollow, 1.0, k); if (k > 0.5) { o.cls = 6.0; } }
    }
    if (u.snow > 0.001 && o.cls != 6.0) { var s = ease(0.55, 0.85, o.n.y + 0.25 * (drift_noise(ground_at * 1.7) - 0.5)) * u.snow; if (kind == 2) { s *= 0.55 * drift_noise(ground_at * 0.5 + 3.0) + 0.15; } o.col = mix(o.col, vec3f(0.82, 0.85, 0.90), s); o.rough = mix(o.rough, 0.75, s); o.glow *= 1.0 - s; if (s > 0.5) { o.cls = 0.0; } o.n = normalize(mix(o.n, N, s * 0.7)); }
  }
  return Made(vec4f(sqrt(sat3(o.col)), o.hollow), vec4f(o.n, o.rough), vec4f(o.glow, o.cls + 8.0 * t.a.x));
}
