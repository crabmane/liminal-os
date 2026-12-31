// The Cinematic look's light (passes.mjs): the sky, what the sky lights, shadows, hollows, haze,
// reflections, and what the lens and the film do with it. Each pass is one triangle over the picture.
@group(0) @binding(8) var noise: texture_3d<f32>;
@group(0) @binding(9) var air: texture_2d<f32>;
@group(0) @binding(10) var pano: texture_2d<f32>;
@group(0) @binding(11) var around: texture_2d<f32>;
@group(0) @binding(12) var depth: texture_depth_2d;
@group(0) @binding(13) var normals: texture_2d<f32>;
@group(0) @binding(14) var colors: texture_2d<f32>;
@group(0) @binding(15) var glows: texture_2d<f32>;
@group(0) @binding(16) var hollows: texture_2d<f32>;
@group(0) @binding(17) var hazes: texture_2d<f32>;
@group(0) @binding(18) var shadows: texture_depth_2d_array;
@group(0) @binding(19) var lamps: texture_2d<f32>;
@group(0) @binding(20) var tiles: texture_2d<u32>;
@group(0) @binding(21) var past: texture_2d<f32>;
@group(0) @binding(22) var source: texture_2d<f32>;
@group(0) @binding(23) var heights: texture_depth_2d;
@group(0) @binding(24) var bloom: texture_2d<f32>;
@group(0) @binding(25) var meters: texture_2d<f32>;
@group(0) @binding(5) var compared: sampler_comparison;

// Directions to a panorama and back: x is the compass, y the height above the horizon.
fn to_pano(d: vec3f) -> vec2f { return vec2f(atan2(d.z, d.x) / (2.0 * PI) + 0.5, 0.5 + 0.5 * sign(d.y) * sqrt(abs(asin(clamp(d.y, -1.0, 1.0))) / (PI * 0.5))); }
fn from_pano(uv: vec2f) -> vec3f { let a = (uv.x - 0.5) * 2.0 * PI; let v = uv.y * 2.0 - 1.0; let e = sign(v) * v * v * PI * 0.5; return vec3f(cos(e) * cos(a), sin(e), cos(e) * sin(a)); }
// Sunlight scattered once in a round atmosphere, and a share for the light scattered more often.
const RG = 6.360e6; const RA = 6.460e6; const BR = vec3f(5.8e-6, 13.5e-6, 33.1e-6); const BO = vec3f(0.65e-6, 1.88e-6, 0.085e-6);
fn shell(p: vec3f, d: vec3f, r: f32) -> f32 { let b = dot(p, d); let h = b * b - (dot(p, p) - r * r); return select(-b + sqrt(max(h, 0.0)), -1.0, h < 0.0); }
@fragment fn air_fs(v: Quad) -> @location(0) vec4f {
  var d = from_pano(v.uv); d.y = max(d.y, 0.0005); d = normalize(d); let p = vec3f(0.0, RG + 300.0, 0.0); let far = shell(p, d, RA); let mu = dot(d, u.sun); let bm = 4.5e-6 * (1.0 + u.mist * 5.0);
  let g = 0.78; let pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu); let pm = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  var sr = vec3f(0.0); var sm = vec3f(0.0); var many = vec3f(0.0); var tr = 0.0; var tm = 0.0; var last = 0.0;
  for (var i = 0; i < 24; i++) {
    let s = (f32(i) + 0.5) / 24.0; let e = f32(i + 1) / 24.0; let dt = far * e * e - last; last += dt; let q = p + d * far * s * s; let h = length(q) - RG; let a = exp(-h / 8000.0) * dt; let b = exp(-h / 1300.0) * dt; tr += a; tm += b;
    let l = shell(q, u.sun, RA); var lr = 0.0; var lm = 0.0; let bq = dot(q, u.sun); let dq = bq * bq - (dot(q, q) - RG * RG); let ground = select(1.0, 0.0, bq < 0.0 && dq > 0.0);
    for (var j = 0; j < 6; j++) { let hl = length(q + u.sun * l * (f32(j) + 0.5) / 6.0) - RG; lr += exp(-hl / 8000.0) * l / 6.0; lm += exp(-hl / 1300.0) * l / 6.0; }
    let view = exp(-(BR * tr + bm * 1.1 * tm + BO * tr)); let at = exp(-(BR * (tr + lr) + bm * 1.1 * (tm + lm) + BO * (tr + lr))) * ground; sr += a * at; sm += b * at; many += (a * BR + b * bm) * view * exp(-(BR * lr) * 0.35);
  }
  let c = u.sun_power * (sr * BR * pr + sm * bm * pm + many * 0.026 * ease(-0.12, 0.35, u.sun.y)); return vec4f(max(c, vec3f(0.0)), 1.0);
}
// Clouds over that air, worked out for a direction: one deck of heaped cloud and a thin high veil.
fn billow(p: vec3f, cover: f32) -> f32 { let a = textureSampleLevel(noise, tiled, p * 0.26, 0.0).r; let b = textureSampleLevel(noise, tiled, p * 0.83 + 0.3, 0.0).g; let c = textureSampleLevel(noise, tiled, p * 2.6 + 0.7, 0.0).g; return ease(1.0 - cover, 1.0 - cover + 0.22, a * 0.62 + b * 0.27 + c * 0.11); }
fn clouds(d: vec3f, sun: vec3f, jitter: f32, steps: i32) -> vec4f {
  if (d.y < 0.02) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let base = 1.5 / (d.y + 0.10); let thick = 0.65; var sum = vec3f(0.0); var T = 1.0; let cover = mix(0.36, 0.93, u.cloud); let mu = dot(d, sun);
  let ph = mix(0.35, 1.0, pow(sat(mu * 0.5 + 0.5), 3.0)) + 2.2 * pow(sat(mu), 24.0);
  for (var i = 0; i < steps; i++) {
    let h = (f32(i) + jitter) / f32(steps); let over = d.xz * (base + h * thick / (d.y + 0.12)) + u.drift; let p = vec3f(over.x, h * 0.9, over.y); let k = billow(p, cover) * ease(0.0, 0.18, h) * ease(1.0, 0.45, h);
    if (k < 0.01) { continue; } let s = billow(p + vec3f(sun.x * 0.16, 0.10 + 0.12 * sun.y, sun.z * 0.16), cover) + 0.6 * billow(p + vec3f(sun.x * 0.42, 0.22 + 0.2 * sun.y, sun.z * 0.42), cover);
    let L = u.sun_light * 0.34 * ph * (exp(-s * 3.0) * 0.86 + 0.14 * exp(-s * 0.7)) + u.sky_top * (0.55 + 0.65 * h) + u.below * (1.0 - h) * 0.8; let a = 1.0 - exp(-k * 7.0 / f32(steps) * 1.9); sum += T * a * L; T *= 1.0 - a; if (T < 0.02) { break; }
  }
  let veil = ease(0.45, 0.95, textureSampleLevel(noise, tiled, vec3f(d.x, 0.0, d.z) / (d.y + 0.25) * vec3f(0.09, 1.0, 0.32) + vec3f(u.drift.x * 0.05, 0.4, 0.0), 0.0).r) * 0.30 * (1.0 - u.cloud); sum += T * veil * (u.sun_light * 0.10 * ph + u.sky_top * 0.4); T *= 1.0 - veil;
  let far = ease(0.02, 0.16, d.y); return vec4f(sum * far, mix(1.0, T, far));
}
fn bare_sky(d: vec3f) -> vec3f { let up = max(d.y, 0.0); return textureSampleLevel(air, wrapped, to_pano(vec3f(d.x, max(d.y, 0.001), d.z)), 0.0).rgb + u.sky_night * (vec3f(0.010, 0.016, 0.034) * (0.35 + 0.65 * exp(-up * 1.5)) + u.below * 0.8 * exp(-up * 5.5)); }
fn star(d: vec3f) -> f32 { let p = d * 170.0; let i = vec3i(floor(p)); let f = fract(p) - 0.5; let r = h21(vec2i(i.x + i.z * 131, i.y)); return select(0.0, ease(0.30, 0.0, length(f)) * (r - 0.984) * 62.0, r > 0.984); }
fn sky_at(d: vec3f, jitter: f32, steps: i32, bright: f32) -> vec3f {
  var c = bare_sky(d);
  if (bright > 0.0) {
    let s = dot(d, u.sun); c += u.sun_light * bright * (ease(0.99990, 0.99996, s) * 55.0 + pow(sat(s), 1800.0) * 0.6); let m = dot(d, u.moon);
    if (u.sky_night > 0.01) { let q = d - u.moon * m; let disc = ease(0.99986, 0.99990, m); c += u.sky_night * bright * vec3f(0.75, 0.82, 1.0) * (disc * (0.55 + 0.45 * sin(q.x * 900.0) * sin(q.y * 700.0 + 1.0)) * 1.2 + pow(sat(m), 700.0) * 0.05); c += u.sky_night * bright * star(d) * vec3f(0.55, 0.62, 0.8) * 0.16 * ease(0.02, 0.35, d.y) * (1.0 - disc); }
  }
  let k = clouds(d, select(u.sun, u.moon, u.sky_night > 0.5), jitter, steps); return mix(c * k.a + k.rgb, u.haze, u.mist_sky * exp(-max(d.y, 0.0) * 3.2));
}
// The panorama everything glossy reflects and everything matt is lit by: sky above, city ground below.
@fragment fn panorama_fs(v: Quad) -> @location(0) vec4f { let d = from_pano(v.uv); var c = sky_at(normalize(vec3f(d.x, abs(d.y), d.z)), 0.5, 9, 0.0); if (d.y < 0.0) { c = mix(c * 0.55, u.ground, ease(0.0, 0.14, -d.y)); } return vec4f(min(c, vec3f(60.0)), 1.0); }
@fragment fn irradiance_fs(v: Quad) -> @location(0) vec4f {
  let n = from_pano(v.uv); let x = normalize(select(cross(n, vec3f(1.0, 0.0, 0.0)), cross(n, vec3f(0.0, 1.0, 0.0)), abs(n.y) < 0.9)); let y = cross(n, x); var s = vec3f(0.0);
  for (var i = 0; i < 96; i++) { let k = (f32(i) + 0.5) / 96.0; let a = f32(i) * 2.399963; let r = sqrt(k); s += textureSampleLevel(pano, wrapped, to_pano(x * (r * cos(a)) + y * (r * sin(a)) + n * sqrt(1.0 - k)), 4.0).rgb; } return vec4f(s / 96.0, 1.0);
}

// Where a pixel is in the world, and what a picture holds at a place on it.
fn dot_at(uv: vec2f, size: vec2u) -> vec2i { return clamp(vec2i(floor(uv * vec2f(size))), vec2i(0), vec2i(size) - 1); }
fn depth_at(uv: vec2f) -> f32 { return textureLoad(depth, dot_at(uv, textureDimensions(depth)), 0); }
fn world_at(uv: vec2f, z: f32) -> vec3f { let w = u.inverse * vec4f(vec3f(uv, z) * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
fn to_screen(w: vec3f) -> vec3f { let c = u.jittered * vec4f(w, 1.0); return c.xyz / c.w * 0.5 + 0.5; }
fn shadow_far(uv: vec2f, i: i32) -> f32 { return textureLoad(shadows, dot_at(uv, textureDimensions(shadows)), i, 0); }
fn shadow_lit(uv: vec2f, i: i32, z: f32) -> f32 { return textureSampleCompareLevel(shadows, compared, uv, i, z); }
const DISC = array<vec2f, 12>(vec2f(-0.326, -0.406), vec2f(-0.840, -0.074), vec2f(-0.696, 0.457), vec2f(-0.203, 0.621), vec2f(0.962, -0.195), vec2f(0.473, -0.480), vec2f(0.519, 0.767), vec2f(0.185, -0.893), vec2f(0.507, 0.064), vec2f(0.896, 0.412), vec2f(-0.322, -0.933), vec2f(-0.792, -0.598));
fn shadow_at(w: vec3f, n: vec3f, grain: f32, taps: i32) -> f32 {
  var i = -1; var q = vec3f(0.0);
  for (var k = 0; k < i32(u.cascades); k++) { let p = (u.shadow_at[k] * vec4f(w + n * u.shadow_size[k].x * 1.6, 1.0)).xyz * 0.5 + 0.5; if (all(p.xy > vec2f(0.015)) && all(p.xy < vec2f(0.985)) && p.z <= 1.0) { i = k; q = p; break; } }
  if (i < 0) { return 1.0; }
  let S = u.shadow_size[i]; let a = grain * 2.0 * PI; let R = mat2x2f(cos(a), sin(a), -sin(a), cos(a)); let bias = S.x * 0.6 / S.y; let reach = max(min(u.softness * 14.0 / S.x, 18.0) * S.z, S.z * 2.2);
  if (taps < 2) { return shadow_lit(q.xy, i, q.z - bias); }
  var disc = DISC; var sum = 0.0; var count = 0.0; for (var k = 0; k < 6; k++) { let z = shadow_far(q.xy + R * disc[k * 2] * reach, i); if (z < q.z - bias * 2.0) { sum += z; count += 1.0; } } if (count < 0.5) { return 1.0; }
  let gap = (q.z - sum / count) * S.y; let r = clamp(gap * u.softness / S.x, 1.1, 22.0) * S.z; var lit = 0.0; for (var k = 0; k < min(taps, 12); k++) { lit += shadow_lit(q.xy + R * disc[k] * r, i, q.z - bias); } return lit / f32(taps);
}
// Hollows: near ones from the depth picture (horizon search in two slices), large ones from a map of
// the roofs' heights, which says how much sky a street sees.
// The middle of the depth picture's own dot: this pass is half as large, and a depth read off its middle
// but placed elsewhere would tilt flat ground.
fn mid(a: vec2f) -> vec2f { return (floor(a / u.pixel) + 0.5) * u.pixel; }
fn arc(h: f32, g: f32, sg: f32) -> f32 { return 0.25 * (-cos(2.0 * h - g) + cos(g) + 2.0 * h * sg); }
fn normal_at(uv: vec2f) -> vec4f { return textureLoad(normals, dot_at(uv, textureDimensions(normals)), 0); }
@fragment fn hollow_fs(v: Quad) -> @location(0) vec4f {
  let here = mid(v.uv); let z = depth_at(here); if (z >= 1.0) { return vec4f(1.0); }
  let p = world_at(here, z); let N = normalize(normal_at(here).xyz); let flat_view = u.ortho > 0.5; let V = select(normalize(u.eye - p), -u.forward, flat_view); let dist = select(max(0.3, dot(p - u.eye, u.forward)), u.ortho, flat_view);
  let n1 = ign(v.at.xy, u.frame); let n2 = fract(n1 * 7.13 + u.frame * 0.618); let R = select(1.8, 1.1, u.indoor > 0.5); let px = clamp(R * u.hollow_scale / dist, 0.004, 0.24); var vis = 0.0; let steps = i32(u.hollow_steps);
  for (var s = 0; s < 2; s++) {
    let a = (f32(s) + n1) * PI * 0.5; let dir = vec2f(cos(a), sin(a)); let st = dir * px * vec2f(u.pixel.x / u.pixel.y, 1.0);
    let q = world_at(here + dir * u.pixel * 3.0, z) - p; let D = normalize(q - V * dot(q, V)); let ax = normalize(cross(D, V)); var pn = N - ax * dot(N, ax); let pl = length(pn); if (pl < 1e-4) { continue; } pn /= pl; let g = sign(dot(D, pn)) * acos(clamp(dot(pn, V), -1.0, 1.0)); var h1 = -1.0; var h2 = -1.0;
    for (var i = 0; i < steps; i++) {
      var k = (f32(i) + n2) / f32(steps); k = k * k + 0.012; var away = st * k; away *= max(1.0, (f32(i) + 1.5) / max(length(away / u.pixel), 1e-3)); let a1 = mid(here + away); let a2 = mid(here - away); let d1 = world_at(a1, depth_at(a1)) - p; let d2 = world_at(a2, depth_at(a2)) - p; let l1 = length(d1); let l2 = length(d2);
      h1 = max(h1, mix(-1.0, dot(d1, V) / l1, sat(1.0 - (l1 / R) * (l1 / R)))); h2 = max(h2, mix(-1.0, dot(d2, V) / l2, sat(1.0 - (l2 / R) * (l2 / R))));
    }
    let b1 = g + min(acos(clamp(h1, -1.0, 1.0)) - g, PI * 0.5); let b2 = g + max(-acos(clamp(h2, -1.0, 1.0)) - g, -PI * 0.5); vis += pl * (arc(b1, g, sin(g)) + arc(b2, g, sin(g))) * 0.5;
  }
  var sky = 1.0;
  if (u.indoor < 0.5) {
    var s = 0.0; var w = 0.0; let size = textureDimensions(heights);
    for (var i = 0; i < 6; i++) {
      let a = (f32(i) + n1) * PI / 3.0; let d = vec2f(cos(a), sin(a)); var slope = 0.0;
      for (var k = 0; k < 4; k++) { let far = (2.0 + f32(k * k) * 5.5) * (0.7 + 0.6 * n2); let uv = (p.xz + N.xz * 0.6 + d * far - u.height_at.xy) * u.height_at.zw; var h = (1.0 - textureLoad(heights, dot_at(uv, size), 0)) * u.height_top; if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { h = 0.0; } slope = max(slope, (h - p.y - 0.4) / far); }
      let k = slope / sqrt(1.0 + slope * slope); let face = max(0.12, dot(N, normalize(vec3f(d.x, 0.9, d.y)))); s += (1.0 - k) * face; w += face;
    }
    sky = sat(s / w);
  }
  return vec4f(sat(vis), sky, sat(dist / 400.0), 1.0);
}
@fragment fn smooth_fs(v: Quad) -> @location(0) vec4f {
  let c = textureSampleLevel(source, clamped, v.uv, 0.0); var s = c; var w = 1.0;
  for (var i = -3; i <= 3; i++) { if (i == 0) { continue; } let n = textureSampleLevel(source, clamped, v.uv + t.a.xy * f32(i), 0.0); let k = exp(-f32(i * i) * 0.16 - abs(n.z - c.z) * 260.0); s += n * k; w += k; } return vec4f(s.xy / w, c.z, 1.0);
}
// Haze between the eye and what it sees, lit by the sun where the sun gets to it (so a gap between two
// towers is a shaft of light), by the sky, and at night by the lamps near the eye.
@fragment fn haze_fs(v: Quad) -> @location(0) vec4f {
  let flat_view = u.ortho > 0.5; let far = world_at(v.uv, depth_at(v.uv)); let start = select(u.eye, world_at(v.uv, 0.0), flat_view); let long = length(far - start); let d = (far - start) / long; let reach = select(min(long, select(230.0, 40.0, u.indoor > 0.5)), 0.0, flat_view); if (reach <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let mu = dot(d, u.dir); let g = 0.72; let ph = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5)) * 0.75 + 0.25 / (4.0 * PI); let n = ign(v.at.xy, u.frame); var sum = vec3f(0.0); var T = 1.0; var last = 0.0; let steps = i32(u.haze_steps);
  for (var i = 0; i < steps; i++) {
    let t1 = reach * pow(f32(i + 1) / f32(steps), 1.7); let along = mix(last, t1, n); let dt = t1 - last; last = t1; let p = start + d * along;
    let k = u.haze_amount.x * exp(-max(p.y, 0.0) * u.haze_amount.y) * (0.65 + 0.7 * textureSampleLevel(noise, tiled, p * 0.021 + vec3f(u.time * 0.012, 0.0, u.time * 0.007), 0.0).r);
    var L = u.haze_light * ph * shadow_at(p, vec3f(0.0), 0.0, 1) + u.haze_sky;
    for (var j = 0; j < i32(u.near_lamps); j++) { let a = textureLoad(lamps, vec2i(j * 3, 0), 0); let b = textureLoad(lamps, vec2i(j * 3 + 1, 0), 0); let c = textureLoad(lamps, vec2i(j * 3 + 2, 0), 0); let q = a.xyz - p; let r2 = dot(q, q); let fall = sat(1.0 - r2 / (a.w * a.w)); let cone = select(1.0, ease(-0.1, 0.7, dot(-q, c.xyz) / max(sqrt(r2), 0.01)), c.w > 0.5); L += b.rgb * fall * fall * cone / (1.0 + r2) * 0.10; }
    let a = 1.0 - exp(-k * dt); sum += T * a * L; T *= 1.0 - a;
  }
  return vec4f(sum, T);
}

// The light on every pixel.
fn D(nh: f32, a: f32) -> f32 { let a2 = a * a; let d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d + 1e-7); }
fn G(nv: f32, nl: f32, a: f32) -> f32 { let k = a * 0.5; return 0.25 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) + 1e-5); }
fn F(f0: vec3f, vh: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - vh, 5.0); }
// A cheap fit of how much of a glossy surface's surroundings it sends to the eye.
fn split(nv: f32, r: f32) -> vec2f { let q = r * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04); let a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y; return vec2f(-1.04, 1.04) * a + q.zw; }
fn room_probe(p: vec3f, ray: vec3f, rough: f32) -> vec3f {
  let r = ray + 1e-5; let m = max(-p / r, (u.room - p) / r); let h = p + ray * min(m.x, min(m.y, m.z)); if (h.y < 0.05) { return u.room_wall * 0.28; } if (h.y <= u.room.y - 0.05) { return u.room_wall * 0.5; }
  let q = abs(fract((h.xz - 2.5) / 4.0 + 0.5) - 0.5) * 4.0; let s = 0.06 + rough * 1.4; return u.room_wall * 0.6 + u.room_light * 5.0 * (1.0 - ease(0.8 - s * 0.5, 0.8 + s, q.x)) * (1.0 - ease(0.25 - s * 0.2, 0.25 + s, q.y)) / (1.0 + rough * 5.0);
}
fn is_whole(c: vec3f) -> bool { return all(c >= vec3f(0.0)) && all(c < vec3f(6e4)); }
@fragment fn light_fs(v: Quad) -> @location(0) vec4f {
  let flat_view = u.ortho > 0.5; let inside = u.indoor > 0.5; let z = depth_at(v.uv); let dir = normalize(world_at(v.uv, 0.999999) - select(u.eye, world_at(v.uv, 0.0), flat_view)); let n = ign(v.at.xy, u.frame); let haze = textureSampleLevel(hazes, clamped, v.uv, 0.0);
  if (z >= 1.0) { var c = vec3f(0.0); if (!inside) { if (flat_view) { c = u.haze; } else { c = sky_at(dir, n, 16, 1.0); } } return vec4f(c * mix(haze.a, 1.0, 0.45) + haze.rgb, 1.0); }
  let at = vec2i(v.at.xy); let p = world_at(v.uv, z); let A = textureLoad(colors, at, 0); let B = textureLoad(normals, at, 0); let E = textureLoad(glows, at, 0); let col = A.rgb * A.rgb; let N = normalize(B.xyz); let V = select(normalize(u.eye - p), -u.forward, flat_view); let rough = B.w; let cls = wrap(E.w, 8.0); let nv = max(dot(N, V), 0.02);
  let metal = cls > 0.5 && cls < 1.5; let leaf = cls > 1.5 && cls < 2.5; let skin = cls > 2.5 && cls < 3.5; let paint = cls > 3.5 && cls < 4.5; let glass = cls > 4.5 && cls < 5.5; let pool = cls > 5.5; let H = textureSampleLevel(hollows, clamped, v.uv, 0.0); let hollow = min(min(A.a, H.x), 1.0);
  let f0 = select(vec3f(select(select(0.04, 0.025, pool), 0.06, glass)), max(col, vec3f(0.03)), metal); let diff = select(col, vec3f(0.0), metal); let a = max(rough * rough, 0.002);
  // the sun or the moon, out of doors; the ceiling's light, indoors
  let nl = dot(N, u.dir); var s = 0.0; if (nl > 0.0 || leaf || skin) { s = shadow_at(p, N, n, i32(u.taps)); }
  if (s > 0.02 && nl > 0.0 && u.contact > 0.0) {
    var along = u.contact * (0.15 + 0.3 * n) * 0.3;
    for (var i = 0; i < 7; i++) { let q = to_screen(p + N * 0.012 + u.dir * along); let zq = depth_at(q.xy); if (zq < q.z - 1e-6) { let gap = dot(world_at(q.xy, zq) - p, u.forward) - dot(u.dir * along, u.forward); if (gap > -0.35 && gap < -0.006 * (1.0 + dot(p - u.eye, u.forward) * 0.05)) { s *= 0.25; break; } } along += u.contact * 0.14; }
  }
  let hv = normalize(V + u.dir); let nh = sat(dot(N, hv)); let vh = sat(dot(V, hv)); let ld = sat(nl); var c = vec3f(0.0);
  let fr = F(f0, vh); let sa = max(a, 0.0025); c += u.light * s * ld * (diff / PI * (1.0 - fr) + fr * min(D(nh, sa) * G(nv, max(ld, 0.02), sa), select(240.0, 6.0, inside)));
  if (leaf) { c += u.light * s * diff / PI * (0.34 * sat(-nl * 0.7 + 0.3) + 0.42 * pow(sat(dot(-V, u.dir)), 4.0)) * vec3f(1.15, 1.12, 0.50); } if (skin) { c += u.light * s * diff / PI * sat((nl + 0.35) / 1.35 - ld) * vec3f(1.0, 0.38, 0.24); }
  if (paint) { c += u.light * s * ld * (0.04 + 0.96 * pow(1.0 - vh, 5.0)) * min(D(nh, 0.004) * G(nv, max(ld, 0.02), 0.004), 260.0); }
  // light from all round: the sky a street can see, and what the ground and the walls send back
  let open = H.y; let occl = mix(vec3f(hollow), pow(vec3f(hollow), 1.0 / (1.0 + diff * 1.4)), 0.8); var amb: vec3f;
  if (inside) { amb = u.room_light * mix(u.room_wall * 0.42, u.room_wall * 0.62 + 0.12, N.y * 0.5 + 0.5); }
  else { amb = textureSampleLevel(around, wrapped, to_pano(N), 0.0).rgb * open + u.ground * (0.55 - 0.45 * N.y) * (1.0 - open * 0.55); }
  c += diff * amb * occl * select(1.0, 1.25, leaf);
  // lamps, signs and headlights that reach this part of the picture
  let tile = vec2i(v.uv * vec2f(24.0, 14.0)); let count = i32(textureLoad(tiles, vec2i(tile.x * 32, tile.y), 0).r); var lit = vec3f(0.0);
  for (var i = 0; i < count; i++) {
    let j = i32(textureLoad(tiles, vec2i(tile.x * 32 + 1 + i, tile.y), 0).r); let a0 = textureLoad(lamps, vec2i(j * 3, 0), 0); let a1 = textureLoad(lamps, vec2i(j * 3 + 1, 0), 0); let a2 = textureLoad(lamps, vec2i(j * 3 + 2, 0), 0); let q = a0.xyz - p; let r2 = dot(q, q); let part = r2 / (a0.w * a0.w); let fall = sat(1.0 - part * part); if (fall <= 0.0) { continue; } let l = q / sqrt(r2);
    let nl1 = dot(N, l); let bend = select(sat(nl1), sat(nl1 * 0.6 + 0.4), leaf); if (bend <= 0.0) { continue; } let cone = select(1.0, ease(a2.w - 1.0, a2.w - 0.55, dot(-l, a2.xyz)), a2.w > 0.5); let h1 = normalize(V + l); let nh1 = sat(dot(N, h1)); let ra = clamp(a + a1.w / (2.0 * sqrt(r2)), 0.0, 1.0); let f1 = F(f0, sat(dot(V, h1)));
    lit += a1.rgb * fall * fall * cone / (r2 + 0.25) * (bend * diff / PI * (1.0 - f1) + sat(nl1) * f1 * min(D(nh1, max(a, 0.004)) * (a / ra) * (a / ra) * G(nv, max(sat(nl1), 0.02), a), 40.0));
  }
  c += lit * mix(1.0, hollow, 0.6);
  // what glossy surfaces mirror: the picture itself where the ray meets it, else the sky or the room
  let R = reflect(-V, N); let sp = split(nv, rough); let see = f0 * sp.x + sp.y; let so = sat(pow(nv + hollow, exp2(-16.0 * rough - 1.0)) - 1.0 + hollow); var env: vec3f; let horizon = mix(open, 1.0, sat(R.y * 1.6 + 0.15));
  if (inside) { env = room_probe(p, R, rough); } else { env = mix(u.ground * 0.8, textureSampleLevel(pano, wrapped, to_pano(R), min(rough * 1.15, 1.0) * u.pano_max).rgb, horizon); }
  let gloss = 1.0 - ease(0.22, 0.52, rough);
  if (u.mirror > 0.0 && gloss > 0.01 && u.has_last > 0.5 && !flat_view) {
    let ray = normalize(R + (vec3f(n, fract(n * 13.7), fract(n * 31.3)) - 0.5) * rough * rough * 1.2); var along = 0.12 + 0.03 * dot(p - u.eye, u.forward); var met = -1.0; var before = 0.0; var q = vec3f(0.0);
    for (var i = 0; i < i32(u.mirror); i++) { let w = p + N * 0.02 + ray * along; q = to_screen(w); if (any(q.xy < vec2f(0.0)) || any(q > vec3f(1.0))) { break; } let zq = depth_at(q.xy); if (zq < q.z && dot(w - world_at(q.xy, zq), u.forward) < 0.6 + along * 0.35) { met = along; break; } before = along; along *= 1.0 + 0.22 * (0.75 + 0.5 * n) * 36.0 / u.mirror; }
    if (met > 0.0) {
      var lo = before; var hi = met; for (var i = 0; i < 5; i++) { let m = (lo + hi) * 0.5; q = to_screen(p + N * 0.02 + ray * m); if (depth_at(q.xy) < q.z) { hi = m; } else { lo = m; } }
      let zq = depth_at(q.xy); let lc = u.last * vec4f(world_at(q.xy, zq), 1.0); let lu = lc.xy / lc.w * 0.5 + 0.5; let ed = smoothstep(vec2f(0.0), vec2f(0.08), lu) * smoothstep(vec2f(0.0), vec2f(0.08), 1.0 - lu); if (zq < 1.0) { env = mix(env, min(textureSampleLevel(past, clamped, lu, 0.0).rgb, vec3f(40.0)), ed.x * ed.y * gloss * sat(1.0 - met / 90.0)); }
    }
  }
  let rim = 0.04 + 0.96 * pow(1.0 - nv, 5.0); c += env * see * so; if (paint) { var over = env; if (!inside) { over = textureSampleLevel(pano, wrapped, to_pano(R), 0.6).rgb * horizon; } c += over * rim * so * 0.85; }
  c += E.rgb * select(1.0, 1.0 - rim, glass);
  // distance: the air's own colour, then the haze with its shafts
  if (!inside && !flat_view) { c = mix(c, mix(bare_sky(normalize(vec3f(dir.x, max(dir.y, 0.02), dir.z))), u.haze, max(u.mist_sky, 0.25)), 1.0 - exp(-pow(length(p - u.eye) / u.fog_far, 2.2))); }
  c = c * haze.a + haze.rgb; if (!is_whole(c)) { c = min(max(c, vec3f(0.0)), vec3f(6e4)); if (!is_whole(c)) { c = vec3f(0.0); } } return vec4f(c, 1.0);
}
// Rain and snow: thin lit streaks laid over the lit picture.
struct Drop { @builtin(position) at: vec4f, @location(0) fade: f32, @location(1) color: vec3f, @location(2) up: f32 }
@vertex fn drops_vs(i: Corner) -> Drop { let w = i.at * i.size + i.pos; let far = length(w - u.eye); return Drop(place(u.jittered, w), ease(0.8, 3.2, far) * (1.0 - ease(14.0, 26.0, far)), i.color.rgb, i.at.y); }
@fragment fn drops_fs(i: Drop) -> @location(0) vec4f { let a = i.fade * mix(0.16 * ease(0.0, 0.3, i.up) * ease(1.0, 0.5, i.up), 0.85, u.drop_solid); return vec4f(i.color * u.drop_tint * a, a); }
// Every frame is drawn a fraction of a pixel aside from the last; this keeps their average, thrown away
// wherever the picture changed. What goes about by itself (people, cars) keeps little of its past, so it
// leaves no trail.
fn softer(c: vec3f) -> vec3f { return c / (1.0 + lum(c)); }
fn harder(c: vec3f) -> vec3f { return c / max(1.0 - lum(c), 1e-3); }
fn to_ycc(c: vec3f) -> vec3f { return vec3f(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
fn to_rgb(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn past_at(uv: vec2f) -> vec3f {
  let p = uv / u.pixel; let c = floor(p - 0.5) + 0.5; let f = p - c; let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f); let w12 = w1 + w2; let a = (c - 1.0) * u.pixel; let b = (c + 2.0) * u.pixel; let m = (c + w2 / w12) * u.pixel;
  let r = vec4f(textureSampleLevel(past, clamped, vec2f(m.x, a.y), 0.0).rgb, 1.0) * w12.x * w0.y + vec4f(textureSampleLevel(past, clamped, vec2f(a.x, m.y), 0.0).rgb, 1.0) * w0.x * w12.y + vec4f(textureSampleLevel(past, clamped, m, 0.0).rgb, 1.0) * w12.x * w12.y + vec4f(textureSampleLevel(past, clamped, vec2f(b.x, m.y), 0.0).rgb, 1.0) * w3.x * w12.y + vec4f(textureSampleLevel(past, clamped, vec2f(m.x, b.y), 0.0).rgb, 1.0) * w12.x * w3.y; return max(r.rgb / r.w, vec3f(0.0));
}
@fragment fn settle_fs(v: Quad) -> @location(0) vec4f {
  var m1 = vec3f(0.0); var m2 = vec3f(0.0); var now = vec3f(0.0); var goes = 0.0; var zn = 1.0; var zo = vec2f(0.0); var weight = 0.0; let size = textureDimensions(source); let top = vec2i(size) - 1;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let at = clamp(vec2i(v.at.xy) + vec2i(x, y), vec2i(0), top); let off = vec2f(f32(x), f32(y)); let c = to_ycc(softer(textureLoad(source, at, 0).rgb)); m1 += c; m2 += c * c; let k = exp(-2.3 * dot(off - u.jitter, off - u.jitter)); now += c * k; weight += k; let z = textureLoad(depth, at, 0); if (z < zn) { zn = z; zo = off; } goes = max(goes, step(7.5, textureLoad(glows, at, 0).a)); } }
  now /= weight; m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0))); let l = u.last * vec4f(world_at(v.uv + zo * u.pixel, zn), 1.0); let uv = l.xy / l.w * 0.5 + 0.5 - (zo - u.jitter) * u.pixel; let fresh = max(harder(to_rgb(now)), vec3f(0.0));
  if (u.has_last < 0.5 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(fresh, 1.0); }
  var old = to_ycc(softer(past_at(uv))); let e = sd * 1.35 + 1e-4; let d = old - m1; let far = abs(d / e); let k = max(far.x, max(far.y, far.z)); if (k > 1.0) { old = m1 + d / k; }
  let blend = max(mix(0.07, 0.14, sat(length((uv - v.uv) / u.pixel) * 0.5)), goes * 0.4); let c = max(harder(to_rgb(mix(old, now, blend))), vec3f(0.0)); return vec4f(select(fresh, c, is_whole(c)), 1.0);
}
fn taken(uv: vec2f) -> vec3f { return min(textureSampleLevel(source, clamped, uv, 0.0).rgb, vec3f(120.0)); }
@fragment fn down_fs(v: Quad) -> @location(0) vec4f {
  let q = v.uv; let x = t.a.x; let y = t.a.y; let e = taken(q); let a = taken(q + vec2f(-2.0 * x, 2.0 * y)); let b = taken(q + vec2f(0.0, 2.0 * y)); let c = taken(q + vec2f(2.0 * x, 2.0 * y)); let d = taken(q + vec2f(-2.0 * x, 0.0)); let f = taken(q + vec2f(2.0 * x, 0.0)); let g = taken(q + vec2f(-2.0 * x, -2.0 * y)); let h = taken(q + vec2f(0.0, -2.0 * y)); let i = taken(q + vec2f(2.0 * x, -2.0 * y));
  let inner = (taken(q + vec2f(-x, y)) + taken(q + vec2f(x, y)) + taken(q + vec2f(-x, -y)) + taken(q + vec2f(x, -y))) * 0.25;
  if (t.a.z < 0.5) { return vec4f(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + inner * 0.5, 1.0); }
  var s = vec4f(0.0); for (var n = 0; n < 5; n++) { var k = inner; var w = 0.5; if (n < 4) { w = 0.125; } if (n == 0) { k = (a + b + d + e) * 0.25; } else if (n == 1) { k = (b + c + e + f) * 0.25; } else if (n == 2) { k = (d + e + g + h) * 0.25; } else if (n == 3) { k = (e + f + h + i) * 0.25; } s += vec4f(k, 1.0) * w / (1.0 + lum(k)); } return vec4f(s.rgb / s.w, 1.0);
}
@fragment fn up_fs(v: Quad) -> @location(0) vec4f { var s = vec3f(0.0); for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { s += textureSampleLevel(source, clamped, v.uv + vec2f(f32(x), f32(y)) * t.a.xy, 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))); } } return vec4f(s / 16.0 * t.a.z, 1.0); }
// How bright the picture is as a whole, followed the way an eye follows it: over about a second.
@fragment fn meter_fs(v: Quad) -> @location(0) vec4f {
  var s = 0.0; var w = 0.0; for (var y = 0; y < 6; y++) { for (var x = 0; x < 10; x++) { let q = (vec2f(f32(x), f32(y)) + 0.5) / vec2f(10.0, 6.0); let k = 1.0 - 0.6 * length(q - vec2f(0.5, 0.45)); s += k * log(max(lum(textureSampleLevel(source, clamped, q, 0.0).rgb), 1e-4)); w += k; } }
  let l = exp(s / w); let want = clamp(0.165 / pow(l, 0.86), u.meter.y, u.meter.z); let before = textureLoad(meters, vec2i(0), 0).r; return vec4f(select(want, mix(before, want, u.meter.x), before > 0.0), l, 0.0, 1.0);
}
// Film: exposure, glow, a filmic curve, the look's grade, a little grain, and the picture scaled up to
// the window with its edges kept.
fn curve(x: vec3f) -> vec3f { return sat3((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); }
fn shown(uv: vec2f) -> vec3f { return textureSampleLevel(source, clamped, uv, 0.0).rgb; }
fn level_of(c: vec3f) -> f32 { let l = lum(c); return l / (1.0 + l); }
@fragment fn film_fs(v: Quad) -> @location(0) vec4f {
  let q = (v.uv - 0.5) * vec2f(1.0, 0.82); var c = shown(v.uv); let a = shown(v.uv + vec2f(u.pixel.x, 0.0)); let b = shown(v.uv - vec2f(u.pixel.x, 0.0)); let d = shown(v.uv + vec2f(0.0, u.pixel.y)); let e = shown(v.uv - vec2f(0.0, u.pixel.y));
  let lo = min(level_of(c), min(min(level_of(a), level_of(b)), min(level_of(d), level_of(e)))); let hi = max(level_of(c), max(max(level_of(a), level_of(b)), max(level_of(d), level_of(e)))); let w = -0.55 * sqrt(sat(min(lo, 1.0 - hi) / max(hi, 1e-3))) * 0.2; c = max((c + (a + b + d + e) * w) / (1.0 + 4.0 * w), vec3f(0.0));
  c = mix(c, textureSampleLevel(bloom, clamped, v.uv, 0.0).rgb, mix(0.045, 0.10, sat(u.film_night))) * textureLoad(meters, vec2i(0), 0).r * (1.0 - 0.62 * dot(q, q)) * u.grade;
  // Late-night urban nostalgia: restrained sodium warmth, cool slate shadows, softer
  // highlight rolloff and subdued saturation. Work in the scene picture, never HUD text.
  let night_grade = sat(u.film_night);
  let l = lum(c); c = mix(vec3f(l), c, mix(1.10, 0.87, night_grade)); c = mix(c, vec3f(l), sat((l - 3.0) * 0.08));
  c = curve(c * mix(0.72, 0.78, night_grade));
  let ordinary = mix(vec3f(0.965, 0.99, 1.06), vec3f(1.03, 1.0, 0.955), ease(0.08, 0.75, lum(c)));
  let late = mix(vec3f(0.91, 1.00, 1.08), vec3f(1.06, 1.00, 0.91), ease(0.06, 0.72, lum(c)));
  c *= mix(vec3f(1.0), mix(ordinary, late, night_grade), 0.6);
  c = pow(sat3(c), vec3f(1.0 / 2.2)); let k = i32(u.frame_no * u.still); c += (h21(vec2i(v.at.xy) + vec2i(k * 37, k * 17)) - 0.5) * mix(0.020, 0.010, lum(c)); return vec4f(c, 1.0);
}
