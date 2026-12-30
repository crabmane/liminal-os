// The main and the sky shader of src/ui/city/gl.mjs, in WGSL.
struct Frame { view_proj: mat4x4f, cam: vec4f, sun: vec4f, sun_color: vec4f, ambient: vec4f, fog: vec4f, zenith: vec4f, look: vec4f }
@group(0) @binding(0) var<uniform> u: Frame;

struct Out { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) at: vec3f, @location(2) color: vec3f, @location(3) param: vec4f, @location(4) size: vec3f }
@vertex fn vs(@location(0) corner: vec3f, @location(1) pos: vec3f, @location(2) size: vec3f, @location(3) color: vec4f, @location(4) param: vec4f) -> Out {
  let c = cos(color.a); let s = sin(color.a);
  let p = corner * size;
  let w = vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + pos;
  var o: Out;
  o.clip = u.view_proj * vec4f(w, 1.0);
  if (u.look.y > 0.0 && o.clip.w > 0.0) { let g = floor(o.clip.xy / o.clip.w * u.look.yz + 0.5) / u.look.yz; o.clip.x = g.x * o.clip.w; o.clip.y = g.y * o.clip.w; }
  o.clip.z = (o.clip.z + o.clip.w) * 0.5; // the matrices keep WebGL's depth range
  o.world = w; o.at = p; o.color = color.rgb; o.param = param; o.size = size;
  return o;
}
fn hash(q: vec2f) -> f32 { var p = fract(q * vec2f(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
@fragment fn fs(i: Out) -> @location(0) vec4f {
  // Rows run down the picture here and up in WebGL, so the two are crossed the other way round.
  let n = normalize(cross(dpdy(i.world), dpdx(i.world)));
  let kind = i.param.x; let night = u.sun.w; let time = u.cam.w;
  var base = i.color; var emit = vec3f(0.0);
  if (kind > 0.5 && kind < 1.5) {
    if (abs(n.y) < 0.5 && u.look.x > 0.5) {
      let side = abs(n.x) > abs(n.z);
      let across = select(i.at.x, i.at.z, side) + select(i.size.x, i.size.z, side) * 0.5;
      let cell = vec2f(floor(across / 3.0), floor(i.at.y / 4.0));
      let f = vec2f(fract(across / 3.0), fract(i.at.y / 4.0));
      let win = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.78);
      let r = hash(cell + vec2f(i.param.z * 17.0, select(7.0, 3.0, side)));
      let lit = step(r, i.param.y);
      let glass = mix(vec3f(0.07, 0.09, 0.13), u.fog.rgb, 0.25);
      let lamp = mix(vec3f(1.0, 0.80, 0.50), vec3f(0.72, 0.90, 1.0), step(0.72, hash(cell * 1.7 + i.param.z)));
      base = mix(base, glass, win);
      emit = win * lit * lamp * (0.18 + 0.82 * night);
    }
  } else if (kind > 1.5 && kind < 2.5) {
    let wide = i.size.x > i.size.z;
    let along = select(i.at.z, i.at.x, wide); let across = select(i.at.x, i.at.z, wide);
    let dash = step(abs(across), 0.14) * step(0.5, fract(along / 6.0)) * step(0.5, n.y);
    base = mix(base, vec3f(0.74, 0.70, 0.56), dash);
    base = mix(base, base * 0.55 + u.fog.rgb * 0.35, u.fog.w * step(0.5, n.y));
  } else if (kind > 2.5 && kind < 3.5) {
    emit = base * (0.35 + 1.1 * night);
  } else if (kind > 3.5) {
    base += 0.05 * sin(i.world.x * 2.0 + time * 1.5) * sin(i.world.z * 2.3 - time);
  }
  let diff = max(dot(n, u.sun.xyz), 0.0);
  var col = base * (u.ambient.rgb + u.sun_color.rgb * diff) + emit;
  let d = length(i.world - u.cam.xyz) * u.sun_color.w;
  col = mix(col, u.fog.rgb, clamp(1.0 - exp(-d * d), 0.0, 1.0));
  if (u.ambient.w > 0.5) {
    let q = vec2i(i.clip.xy) & vec2i(3);
    let b = f32((q.x * 5 + q.y * 11 + ((q.x ^ q.y) & 1) * 7) & 15) / 16.0;
    col = floor(col * 31.0 + b) / 31.0;
  }
  return vec4f(col, 1.0);
}
struct Sky { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@vertex fn sky_vs(@builtin(vertex_index) i: u32) -> Sky { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return Sky(vec4f(p * 2.0 - 1.0, 0.9999, 1.0), p); }
@fragment fn sky_fs(i: Sky) -> @location(0) vec4f { return vec4f(mix(u.fog.rgb, u.zenith.rgb, clamp(i.uv.y * 1.4 - 0.2 + u.zenith.w, 0.0, 1.0)), 1.0); }
