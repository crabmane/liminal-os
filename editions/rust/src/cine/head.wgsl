// What every shader of the Cinematic look shares (src/ui/city/cine/glsl.mjs, in WGSL).
// Pictures drawn here are kept the way WebGL keeps them, first row at the bottom: every pass but the
// last draws upside down, so a place in a picture is the same two numbers in both editions.
const PI = 3.14159265;
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0.0), vec3f(1.0)); }
// Smoothly from 0 to 1 as x goes from a to b; a may be the larger of the two.
fn ease(a: f32, b: f32, x: f32) -> f32 { let t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
fn wrap(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn wrap2(x: vec2f, y: f32) -> vec2f { return x - y * floor(x / y); }
fn ih(v: u32) -> u32 { var x = v; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
fn h21(p: vec2i) -> f32 { return f32(ih((bitcast<u32>(p.x) * 0x9E3779B9u) ^ ih(bitcast<u32>(p.y) + 0x51ed270bu)) >> 8u) / 16777216.0; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
// Noise that is spread evenly over neighbouring pixels and frames: what the settled picture averages away.
fn ign(at: vec2f, f: f32) -> f32 { let p = at + 5.588238 * wrap(f, 64.0); return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
struct Quad { @builtin(position) at: vec4f, @location(0) uv: vec2f }
fn corner(i: u32) -> vec2f { return vec2f(f32((i << 1u) & 2u), f32(i & 2u)); }
@vertex fn quad(@builtin(vertex_index) i: u32) -> Quad { let p = corner(i); return Quad(vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0), p); }
// The last pass alone draws the right way up, for the window.
@vertex fn quad_up(@builtin(vertex_index) i: u32) -> Quad { let p = corner(i); return Quad(vec4f(p * 2.0 - 1.0, 0.0, 1.0), p); }
