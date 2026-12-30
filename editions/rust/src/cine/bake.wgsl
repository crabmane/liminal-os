// The surfaces of the Cinematic look, made on this device when the look is first drawn (bake.mjs):
// brick, concrete, stone and the rest are worked out into two picture arrays with smaller copies, once.
// No image is shipped, read or downloaded. The first holds colour (a factor about 0.5 on the surface's
// own colour) and height; the second the slope of that height, roughness and the light a hollow gets.
@group(0) @binding(0) var relief_from: texture_2d<f32>;
@group(0) @binding(1) var<uniform> relief_slope: vec4f;
@group(0) @binding(2) var mip_sampler: sampler;
struct Surf { col: vec3f, h: f32, rough: f32 }
struct Baked { @location(0) color: vec4f, @location(1) relief: vec4f }

// Value noise and cell noise that repeat after `per` cells, so a tile meets itself without a seam.
fn cell_of(i: vec2i, per: i32) -> vec2i { return ((i % per) + per) % per; }
fn n2(p: vec2f, per: i32) -> f32 {
  let i = vec2i(floor(p)); var f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = cell_of(i, per); let b = (a + 1) % per;
  return mix(mix(h21(a), h21(vec2i(b.x, a.y)), f.x), mix(h21(vec2i(a.x, b.y)), h21(b), f.x), f.y);
}
fn fbm(uv: vec2f, first: i32, oct: i32) -> f32 { var s = 0.0; var a = 0.5; var w = 0.0; var per = first; for (var i = 0; i < oct; i++) { s += a * n2(uv * f32(per), per); w += a; a *= 0.5; per *= 2; } return s / w; }
fn cells(p: vec2f, per: i32) -> vec3f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = cell_of(i + vec2i(x, y), per); let o = vec2f(h21(c), h21(c + vec2i(71, 13)));
    let d = length(vec2f(f32(x), f32(y)) + o * 0.86 + 0.07 - f); if (d < d1) { d2 = d1; d1 = d; id = h21(c + vec2i(5, 97)); } else if (d < d2) { d2 = d; }
  } }
  return vec3f(d1, d2, id);
}
// One course of rectangles: x is the distance to the nearest joint in tiles, yzw say which one it is.
fn courses(uv: vec2f, n: vec2f, stagger: f32) -> vec4f {
  var p = uv * n; let row = floor(p.y); p.x += stagger * wrap(row, 2.0); let c = vec2i(vec2f(wrap(floor(p.x), n.x), row)); let f = fract(p);
  let e = min(f, 1.0 - f) / n; return vec4f(min(e.x, e.y), h21(c + vec2i(3, 7)), h21(c + vec2i(41, 19)), h21(c + vec2i(11, 83)));
}
// What each layer is made of: from a place on the tile and three sizes of mottling (big, mid, fine).
// Every layer is a program of its own; one for all of them takes some compilers minutes.
// cast panels, stains, pinholes
fn concrete(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(2.0, 2.0), 0.0); let joint = ease(0.0015, 0.004, c.x);
  let pin = cells(uv * 42.0, 42); let hole = ease(0.16, 0.09, pin.x) * step(0.72, pin.z);
  let streak = fbm(vec2f(uv.x * 6.0, uv.y * 0.5), 4, 4);
  var col = vec3f(0.5 + 0.17 * (big - 0.5) + 0.16 * (mid - 0.5) + 0.08 * (fine - 0.5) + 0.05 * (c.y - 0.5) - 0.10 * max(streak - 0.55, 0.0)); col *= mix(0.62, 1.0, joint) * (1.0 - 0.45 * hole);
  return Surf(col, 0.5 + 0.10 * (mid - 0.5) + 0.12 * (fine - 0.5) - 0.45 * hole - 0.5 * (1.0 - joint), 0.78 + 0.14 * (mid - 0.5));
}
// brick in running bond
fn brick(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(10.0, 30.0), 0.5); let w = c.x * 2.4 + (fine - 0.5) * 0.004; let b = ease(0.0045, 0.0085, w);
  let tone = mix(vec3f(0.40, 0.36, 0.34), vec3f(0.62, 0.55, 0.50), c.y) * (0.86 + 0.3 * c.z * step(0.86, c.w) + 0.26 * (fine - 0.5) + 0.2 * (mid - 0.5));
  return Surf(mix(vec3f(0.50, 0.49, 0.47) * (0.9 + 0.3 * (fine - 0.5)), tone, b), b * (0.62 + 0.1 * c.z) + 0.16 * (fine - 0.5), mix(0.95, 0.80 + 0.1 * c.w, b));
}
// cut stone
fn ashlar(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(4.0, 8.0), 0.5); let w = c.x * 3.2; let block = ease(0.004, 0.022, w);
  let col = vec3f(0.5 + 0.13 * (c.y - 0.5) + 0.14 * (mid - 0.5) + 0.09 * (fine - 0.5) + 0.08 * (big - 0.5)) * vec3f(1.02, 1.0, 0.96) * mix(0.60, 1.0, ease(0.003, 0.008, w));
  return Surf(col, block * 0.55 + 0.12 * (mid - 0.5) + 0.10 * (fine - 0.5), 0.70 + 0.12 * (mid - 0.5));
}
// render, trowelled
fn stucco(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf { let t = fbm(uv + vec2f(mid * 0.03, 0.0), 24, 5); return Surf(vec3f(0.5 + 0.12 * (big - 0.5) + 0.09 * (t - 0.5)), 0.5 + 0.35 * (t - 0.5) + 0.12 * (fine - 0.5), 0.88); }
// sheet metal in panels
fn panel(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(2.0, 4.0), 0.0); let w = c.x * 3.0; let seam = ease(0.003, 0.009, w); let brush = n2(vec2f(uv.x * 6.0, uv.y * 512.0), 512);
  return Surf(vec3f(0.5 + 0.05 * (c.y - 0.5) + 0.05 * (brush - 0.5) + 0.06 * (big - 0.5)) * mix(0.45, 1.0, seam), seam * 0.6 + 0.03 * (brush - 0.5) + 0.05 * (big - 0.5), 0.36 + 0.10 * (brush - 0.5) + 0.16 * (mid - 0.5));
}
// boards
fn wood(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let n = 6.0; let x = uv.x * n; let f = fract(x); let e = min(f, 1.0 - f) / n * 1.2; let r = h21(vec2i(i32(floor(x)), 9)); let gap = ease(0.001, 0.004, e);
  let warp = n2(vec2f(uv.x * 18.0, uv.y * 3.0 + r * 7.0), 18) * 0.6; let g = n2(vec2f(uv.x * 96.0 + warp * 4.0, uv.y * 4.0 + r * 31.0), 96); let ring = 0.5 + 0.5 * sin((uv.x * n + warp) * 26.0 + r * 40.0 + n2(uv * vec2f(12.0, 5.0), 12) * 7.0);
  return Surf(vec3f(0.52, 0.49, 0.45) * (0.78 + 0.30 * r + 0.26 * (g - 0.5) + 0.14 * (ring - 0.5)) * mix(0.35, 1.0, gap), gap * 0.5 + 0.10 * (g - 0.5) + 0.05 * ring, 0.52 + 0.18 * (g - 0.5) + 0.05 * r);
}
// paving slabs
fn paving(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(4.0, 4.0), 0.5); let slab = ease(0.003, 0.010, c.x * 2.4); let sp = cells(uv * 120.0, 120);
  return Surf(vec3f(0.5 + 0.14 * (c.y - 0.5) + 0.13 * (mid - 0.5) + 0.12 * (sp.z - 0.5) * 0.6 + 0.10 * (big - 0.5)) * mix(0.48, 1.0, slab), slab * (0.55 + 0.05 * c.z) + 0.07 * (fine - 0.5) + 0.04 * sp.z, 0.74 + 0.12 * (mid - 0.5) - 0.05 * c.w);
}
// stones in tar, a few hairline cracks
fn asphalt(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let a = cells(uv * 150.0, 150); let b = cells(uv * 83.0, 83); let cr = cells(uv * 3.0 + (mid - 0.5) * 0.5, 3); let crack = (1.0 - ease(0.004, 0.02, cr.y - cr.x)) * ease(0.52, 0.62, big);
  let stone = ease(0.55, 0.25, a.x); let small = ease(0.5, 0.2, b.x);
  return Surf(vec3f(0.44 + 0.26 * stone * (a.z - 0.35) + 0.14 * (b.z - 0.5) * small + 0.2 * (big - 0.5) + 0.12 * (mid - 0.5)) * (1.0 - 0.5 * crack), 0.4 + 0.34 * stone + 0.12 * small - 0.5 * crack, 0.86 - 0.10 * stone + 0.1 * (big - 0.5));
}
// a lawn seen between its blades
fn lawn(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let g = n2(vec2f(uv.x * 180.0, uv.y * 60.0), 60); let k = n2(vec2f(uv.x * 70.0 + 40.0, uv.y * 190.0), 10); let t = fbm(uv, 40, 3);
  return Surf(vec3f(0.50, 0.52, 0.42) * (0.62 + 0.42 * g + 0.28 * k + 0.4 * (mid - 0.5) + 0.35 * (big - 0.5)), 0.4 * g + 0.3 * k + 0.3 * t, 0.92);
}
fn bark(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf { let r = fbm(vec2f(uv.x + 0.05 * (mid - 0.5), uv.y * 0.18), 14, 4); let k = abs(r * 2.0 - 1.0); return Surf(vec3f(0.52, 0.49, 0.46) * (0.55 + 0.9 * k + 0.2 * (fine - 0.5)), k * 1.1, 0.94); }
// gravel on a roof
fn gravel(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf { let a = cells(uv * 46.0, 46); let b = cells(uv * 90.0, 90); return Surf(vec3f(0.40 + 0.34 * (a.z - 0.3) * ease(0.6, 0.2, a.x) + 0.1 * (b.z - 0.5) + 0.22 * (big - 0.5)), 0.8 * (1.0 - a.x) + 0.2 * (1.0 - b.x), 0.93); }
// shingles, each course over the next
fn shingle(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf { let c = courses(uv, vec2f(8.0, 14.0), 0.5); let f = fract(uv.y * 14.0); return Surf(vec3f(0.5 + 0.24 * (c.y - 0.5) + 0.14 * (fine - 0.5) + 0.12 * (big - 0.5)) * mix(0.5, 1.0, ease(0.0012, 0.004, c.x)) * (0.72 + 0.3 * (1.0 - f)), (1.0 - f) * 0.9 + 0.08 * c.z + 0.08 * (fine - 0.5), 0.86); }
// cloth and carpet
fn fabric(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let p = uv * 64.0; let a = sin(p.x * PI * 2.0) * 0.5 + 0.5; let b = sin(p.y * PI * 2.0) * 0.5 + 0.5; let t = mix(a, b, step(0.5, fract((floor(p.x) + floor(p.y)) * 0.5)));
  return Surf(vec3f(0.44 + 0.14 * t + 0.16 * (fine - 0.5) + 0.06 * (mid - 0.5)), t * 0.6 + 0.3 * (fine - 0.5), 0.95);
}
// polished floor tile with chips of stone
fn tile(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(4.0, 4.0), 0.0); let t = ease(0.0012, 0.0035, c.x * 2.4); let a = cells(uv * 70.0, 70); let b = cells(uv * 31.0, 31);
  var col = vec3f(0.5 + 0.05 * (c.y - 0.5) + 0.05 * (big - 0.5)); col = mix(col, vec3f(0.30 + 0.5 * a.z), ease(0.36, 0.30, a.x) * 0.35); col = mix(col, vec3f(0.36, 0.32, 0.30) + 0.35 * b.z, ease(0.30, 0.25, b.x) * step(0.6, b.z) * 0.35);
  return Surf(col * mix(0.62, 1.0, t), 0.5 * t + 0.01 * (mid - 0.5), mix(0.7, 0.16 + 0.10 * (mid - 0.5) + 0.10 * (big - 0.5), t));
}
// ceiling tile in its grid
fn ceiling(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let c = courses(uv, vec2f(2.0, 2.0), 0.0); let w = c.x * 1.2; let bar = ease(0.012, 0.014, w); let a = cells(uv * 64.0, 64); let pit = ease(0.24, 0.14, a.x) * step(0.4, a.z) * bar;
  return Surf(vec3f(0.5 + 0.03 * (c.y - 0.5) - 0.16 * pit) * mix(1.04, 1.0, bar) * mix(0.55, 1.0, ease(0.0, 0.006, abs(w - 0.013))), 0.55 - 0.14 * bar - 0.25 * pit, mix(0.5, 0.92, bar));
}
fn corrugated(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  let rust = ease(0.60, 0.80, big + 0.25 * (mid - 0.5));
  return Surf(mix(vec3f(0.5 + 0.10 * (mid - 0.5) + 0.06 * (fine - 0.5)), vec3f(0.44, 0.30, 0.20) * (0.8 + 0.5 * fine), rust * 0.65), sin(uv.x * PI * 2.0 * 8.0) * 0.5 + 0.5, mix(0.42, 0.85, rust));
}
// a spray of leaves: height is what is leaf and what is air
fn leaves(uv: vec2f, big: f32, mid: f32, fine: f32) -> Surf {
  var cover = 0.0; var tone = 0.0; var vein = 0.0;
  for (var i = 0; i < 26; i++) {
    let a = h21(vec2i(i, 3)) * PI * 2.0; let r = 0.07 + 0.34 * sqrt(h21(vec2i(i, 17))); let o = vec2f(0.5) + r * vec2f(cos(a), sin(a)); let t = a + (h21(vec2i(i, 29)) - 0.5) * 1.6; let l = 0.085 + 0.045 * h21(vec2i(i, 31));
    let p = uv - o; let q = vec2f(p.x * cos(t) + p.y * sin(t), -p.x * sin(t) + p.y * cos(t)); let x = clamp(q.x / l * 0.5 + 0.5, 0.0, 1.0); let w = l * 0.46 * sin(PI * pow(x, 0.75)); let inside = step(abs(q.x), l) * ease(0.003, -0.002, abs(q.y) - w);
    if (inside > 0.5) { cover = 1.0; tone = h21(vec2i(i, 53)); vein = ease(0.004, 0.0, abs(q.y)) * 0.5 + 0.18 * (0.5 + 0.5 * sin((q.x - abs(q.y) * 1.2) * 220.0)); }
  }
  return Surf(vec3f(0.40, 0.46, 0.34) * (0.75 + 0.55 * tone) + 0.10 * vein, cover, 0.62);
}
// Colour and height into the first map, height and roughness kept apart for the second. The entry points
// `bake_<layer>` are written by cine.rs, one for each function above.
fn baked(s: Surf) -> Baked { let h = sat(s.h); return Baked(vec4f(sat3(s.col), h), vec4f(h, clamp(s.rough, 0.04, 1.0), 0.0, 1.0)); }
fn mottle(uv: vec2f) -> vec3f { return vec3f(fbm(uv, 3, 4), fbm(uv + 0.31, 12, 4), fbm(uv + 0.77, 64, 3)); }
// The second map from the heights of the first: the slope, the roughness, and how deep a spot lies
// between its neighbours.
@fragment fn relief(v: Quad) -> @location(0) vec4f {
  let p = vec2i(v.at.xy); let n = vec2i(textureDimensions(relief_from)); let s = textureLoad(relief_from, p, 0).xy;
  let l = textureLoad(relief_from, vec2i((p.x + n.x - 1) % n.x, p.y), 0).x; let r = textureLoad(relief_from, vec2i((p.x + 1) % n.x, p.y), 0).x; let d = textureLoad(relief_from, vec2i(p.x, (p.y + n.y - 1) % n.y), 0).x; let u = textureLoad(relief_from, vec2i(p.x, (p.y + 1) % n.y), 0).x;
  let slope = normalize(vec3f(vec2f(l - r, d - u) * relief_slope.x, 1.0));
  let hollow = sat(1.0 - max(0.0, (l + r + d + u) * 0.25 - s.x) * 2.2) * mix(0.72, 1.0, ease(0.0, 0.5, s.x));
  return vec4f(slope.xy * 0.5 + 0.5, s.y, hollow);
}
// A picture at half its size.
@fragment fn smaller(v: Quad) -> @location(0) vec4f { return textureSampleLevel(relief_from, mip_sampler, v.uv, 0.0); }
