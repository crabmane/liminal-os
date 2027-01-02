//! The Cinematic look's renderer (cine/pipeline.mjs on wgpu): the same city, drawn the long way. A frame
//! is the sun's shadows, a map of the roofs, what every surface is made of, hollows, haze, the light,
//! rain, the settled picture, glow and film. It is made the first time the look is chosen, a little a
//! frame, and says in words why it cannot be where a device refuses one of its pictures or programs: the
//! city then keeps a lighter look. What an owner's imported model looks like is not drawn in this
//! edition in any look, so it is not here either.
use crate::gpu::{keep, still, List, Stats};
use crate::view3d::{look_up, mul, ortho, Eye, Mat, V3};
use eframe::egui::TextureId;
use eframe::egui_wgpu::RenderState;
use eframe::wgpu::{self, util::DeviceExt, BindingResource as Res, TextureFormat as Fmt, TextureView as View};
use liminal_city::atmosphere::Sky;
use liminal_city::cine::{build::Made, lamps::{Lamp, LampTable, Seen, MAX_LAMPS, PER_TILE, TILES}, light::light_at, materials::{front_table, material_table, LAYERS}, shapes::{make_shapes, Fine, CORNER, SHAPES}};
use liminal_city::cull::{out_of_view, Bounds};
use liminal_city::looks::Theme;
use liminal_city::scene::{hex_rgb, STRIDE};
use std::future::Future;
use std::pin::pin;
use std::task::{Context, Poll, Waker};
use std::time::{Duration, Instant};

/// How much of everything a machine is asked for. `cine::detail` goes down or up a step by how long
/// frames take; every step draws the same city.
struct Level { scale: f32, shadow: u32, cascades: usize, taps: f32, hollow: f32, haze: f32, mirror: f32, contact: f32, bloom: usize, every_shadow: u64 }
const LEVELS: [Level; 4] = [
    /* low */ Level { scale: 0.5, shadow: 1024, cascades: 2, taps: 4.0, hollow: 3.0, haze: 6.0, mirror: 0.0, contact: 0.0, bloom: 4, every_shadow: 3 },
    /* medium */ Level { scale: 0.7, shadow: 1536, cascades: 3, taps: 7.0, hollow: 4.0, haze: 9.0, mirror: 14.0, contact: 0.35, bloom: 5, every_shadow: 2 },
    /* high */ Level { scale: 0.85, shadow: 2048, cascades: 3, taps: 9.0, hollow: 5.0, haze: 14.0, mirror: 26.0, contact: 0.5, bloom: 6, every_shadow: 2 },
    /* full */ Level { scale: 1.0, shadow: 2048, cascades: 3, taps: 12.0, hollow: 7.0, haze: 20.0, mirror: 40.0, contact: 0.6, bloom: 6, every_shadow: 1 },
];
/// How far the height of each layer stands out, in metres: what turns a height into a slope.
const DEPTHS: [f64; LAYERS.len()] = [0.006, 0.012, 0.016, 0.004, 0.006, 0.004, 0.008, 0.010, 0.05, 0.03, 0.024, 0.016, 0.0016, 0.003, 0.006, 0.022, 0.0];
/// The most time one frame gives to making the look.
const MAKE: Duration = Duration::from_millis(12);

/// Optional counts and CPU-side durations of the actual setup operations. No driver fence,
/// scheduling change, disk cache or shader contents are involved in these measurements.
#[derive(Clone, Copy)]
pub(crate) enum PrepStage { Initial, Pipeline, BakePipeline, Surface }
#[derive(Default)]
struct StageTiming { count: u32, sum_us: u128, max_us: u128 }
#[derive(Default)]
pub(crate) struct PrepTiming { stages: [StageTiming; 4] }
impl PrepTiming {
    pub(crate) fn record(&mut self, stage: PrepStage, took: Duration) {
        let s = &mut self.stages[stage as usize];
        let us = took.as_micros();
        s.count += 1;
        s.sum_us += us;
        s.max_us = s.max_us.max(us);
    }
    pub(crate) fn report(&self) {
        let [init, pipe, bake, surf] = &self.stages;
        println!("CINE_PREP_TIMINGS init_count={} init_sum_us={} init_max_us={} pipeline_count={} pipeline_sum_us={} pipeline_max_us={} bake_pipeline_count={} bake_pipeline_sum_us={} bake_pipeline_max_us={} surface_count={} surface_sum_us={} surface_max_us={}",
            init.count, init.sum_us, init.max_us, pipe.count, pipe.sum_us, pipe.max_us, bake.count, bake.sum_us, bake.max_us, surf.count, surf.sum_us, surf.max_us);
    }
}

const HDR: Fmt = Fmt::Rgba16Float;
const DEPTH: Fmt = Fmt::Depth32Float;
const PICTURE: Fmt = Fmt::Rgba8Unorm;
const ROOF_TOP: f32 = 260.0;
/// Places in the buffer of what changes from pass to pass: three shadows, the roofs, the solids that
/// stay and those that go about, two smoothings, then down and up.
const ROOF: u64 = 3; const STAYS: u64 = 4; const GOES: u64 = 5; const SMOOTH: u64 = 6; const DOWN: u64 = 8; const UP: u64 = 14;
const TURNS: u64 = 20; const TURN: u64 = 256;

/// A program and the numbers of what it reads (the bindings of solid.wgsl and light.wgsl).
struct Program { pipe: wgpu::RenderPipeline, layout: wgpu::BindGroupLayout, reads: &'static [u32] }
/// What a full-screen pass draws with: its name, what it reads, what it draws into, and how it blends.
type Pass = (&'static str, &'static [u32], Fmt, Option<wgpu::BlendState>);
const PASSES: [Pass; 12] = [
    ("air_fs", &[0], HDR, None), ("panorama_fs", &[0, 3, 4, 8, 9], HDR, None), ("irradiance_fs", &[3, 10], HDR, None), ("hollow_fs", &[0, 12, 13, 23], PICTURE, None), ("smooth_fs", &[1, 2, 22], PICTURE, None), ("haze_fs", &[0, 4, 5, 8, 12, 18, 19], HDR, None),
    ("light_fs", &[0, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], HDR, None), ("settle_fs", &[0, 2, 12, 15, 21, 22], HDR, None), ("down_fs", &[1, 2, 22], HDR, None), ("up_fs", &[1, 2, 22], HDR, Some(wgpu::BlendState { color: ADD, alpha: ADD })), ("meter_fs", &[0, 2, 22, 25], HDR, None), ("film_fs", &[0, 2, 22, 24, 25], PICTURE, None),
];
const ADD: wgpu::BlendComponent = wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add };
#[derive(Clone, Copy)]
enum P { Air, Panorama, Irradiance, Hollow, Smooth, Haze, Light, Settle, Down, Up, Meter, Film, Solid, Leafy, Shadow, ShadowLeafy, Roofs, Drops }
const PROGRAMS: usize = P::Drops as usize + 1;
const LEAFY: [usize; 5] = [Fine::TreeA as usize, Fine::TreeB as usize, Fine::TreeFar as usize, Fine::Bush as usize, Fine::Turf as usize];

type Lists = [Option<List>; SHAPES];
fn stood(device: &wgpu::Device, made: &Made) -> Lists { std::array::from_fn(|i| still(device, bytemuck::cast_slice(&made.lists[i]))) }
struct Block { id: (i64, i64), full: bool, bounds: Bounds, lists: Lists, lamps: Vec<Lamp> }
/// The city or a room as this look keeps it: what stays, block by block, and what goes about.
#[derive(Default)]
pub struct FineSet { room: Lists, room_lamps: Vec<Lamp>, blocks: Vec<Block>, live: Lists, drops: Option<List>, changed: bool, pub stats: Stats }
impl FineSet {
    /// The room somebody is in, in place of the city's blocks.
    pub fn fix(&mut self, device: &wgpu::Device, made: &Made) { self.room = stood(device, made); self.room_lamps.clone_from(&made.lamps); self.changed = true; }
    pub fn block(&mut self, device: &wgpu::Device, id: (i64, i64), full: bool, bounds: Bounds, made: &Made) { self.blocks.retain(|c| c.id != id); self.blocks.push(Block { id, full, bounds, lists: stood(device, made), lamps: made.lamps.clone() }); self.changed = true; }
    pub fn has(&self, id: (i64, i64)) -> Option<bool> { self.blocks.iter().find(|c| c.id == id).map(|c| c.full) }
    pub fn drop_blocks(&mut self, keep: impl Fn((i64, i64)) -> bool) { let n = self.blocks.len(); self.blocks.retain(|c| keep(c.id)); self.changed |= n != self.blocks.len(); }
    /// What moves, and the rain or snow, for the next picture.
    pub fn live(&mut self, state: &RenderState, made: &Made, drops: &[f32]) { for (slot, list) in self.live.iter_mut().zip(&made.lists) { keep(state, slot, bytemuck::cast_slice(list)); } keep(state, &mut self.drops, bytemuck::cast_slice(drops)); }
}
/// What a frame is drawn from, besides the solids. `half` is set for the two cameras that look down.
pub struct Shot<'a> { pub eye: &'a Eye, pub half: Option<f32>, pub focus: (f64, f64), pub aspect: f32, /** Half of one over the tangent of half the angle of view. */ pub zoom: f32, pub hours: f64, pub sky: Option<&'a Sky>, pub theme: Option<&'a Theme>, /** Width, height and depth of the room, and its walls' colour. */ pub indoor: Option<(V3, &'a str)>, pub lamps: &'a [Lamp], /** The scenery's clock; it stands at 0 where nothing may move. */ pub time: f32, pub now: f64, pub level: usize }

struct Target { view: View, size: (u32, u32) }
struct Targets { size: (u32, u32), depth: View, color: View, normal: View, glow: View, hollow: [Target; 2], haze: View, lit: View, past: [View; 2], down: Vec<Target> }
#[derive(Clone, Copy, Default)]
struct Shadow { m: Mat, texel: f32, range: f32, stamp: [i64; 8] }
/// What is still to be made: programs, then surfaces. The number is the next one.
enum Making { Programs(usize), Surfaces(usize), Done }
pub struct Cine {
    making: Making, modules: Option<(wgpu::ShaderModule, wgpu::ShaderModule)>, made: Vec<Program>, bakery: Vec<wgpu::RenderPipeline>, tile: u32,
    bake_heights: Option<View>,
    #[cfg(test)] scratch_creations: usize,
    shapes: Vec<(wgpu::Buffer, u32)>, surfaces: [wgpu::Texture; 2], surface_views: [View; 2], samplers: [wgpu::Sampler; 4], frame: wgpu::Buffer, turns: wgpu::Buffer,
    noise: View, air: View, pano: wgpu::Texture, pano_view: View, around: View, roofs: View, meters: [View; 2], lamp_table: LampTable, lamps: (wgpu::Texture, View), tiles: (wgpu::Texture, View),
    level: usize, shadow_map: Option<(View, Vec<View>)>, shadows: [Shadow; 3], targets: Option<Targets>, picture: Option<((u32, u32), View, TextureId)>, texture: Option<TextureId>,
    sky_key: [i64; 4], roof_at: [f32; 3], count: u64, last: Mat, has_last: bool, was_inside: bool, last_now: f64,
}

fn answer<T>(f: impl Future<Output = T>) -> Option<T> { match pin!(f).poll(&mut Context::from_waker(Waker::noop())) { Poll::Ready(v) => Some(v), Poll::Pending => None } }
/// Runs something the device may refuse, and gives its words if it does. A device of this computer
/// answers at once; one that does not is taken at its word.
fn tried<T>(device: &wgpu::Device, make: impl FnOnce() -> T) -> Result<T, String> {
    // The three kinds of refusal; one that nobody waits for would end the whole window.
    let (all, room, inner) = (device.push_error_scope(wgpu::ErrorFilter::Validation), device.push_error_scope(wgpu::ErrorFilter::OutOfMemory), device.push_error_scope(wgpu::ErrorFilter::Internal));
    let made = make();
    let said = [answer(inner.pop()), answer(room.pop()), answer(all.pop())]; // every scope is closed, whatever the first one says
    match said.into_iter().flatten().flatten().next() { Some(e) => Err(short(&e.to_string())), None => Ok(made) }
}
/// The first line of what a driver says that says anything, short enough for the screen.
fn short(e: &str) -> String { let line = e.lines().map(str::trim).rfind(|l| !l.is_empty()).unwrap_or("it gave no reason"); line.chars().take(160).collect() }
fn picture(device: &wgpu::Device, (width, height): (u32, u32), layers: u32, mips: u32, format: Fmt) -> wgpu::Texture {
    let copied = matches!(format, Fmt::Rgba32Float | Fmt::R16Uint | Fmt::Rg8Unorm);
    let usage = wgpu::TextureUsages::TEXTURE_BINDING | if copied { wgpu::TextureUsages::COPY_DST } else { wgpu::TextureUsages::RENDER_ATTACHMENT };
    device.create_texture(&wgpu::TextureDescriptor { label: Some("cine"), size: wgpu::Extent3d { width, height, depth_or_array_layers: layers }, mip_level_count: mips, sample_count: 1, dimension: if format == Fmt::Rg8Unorm { wgpu::TextureDimension::D3 } else { wgpu::TextureDimension::D2 }, format, usage, view_formats: &[] })
}
fn seen(t: &wgpu::Texture) -> View { t.create_view(&Default::default()) }
fn array_of(t: &wgpu::Texture) -> View { t.create_view(&wgpu::TextureViewDescriptor { dimension: Some(wgpu::TextureViewDimension::D2Array), ..Default::default() }) }
/// One layer at one size of a picture, to draw into.
fn one(t: &wgpu::Texture, layer: u32, mip: u32) -> View { t.create_view(&wgpu::TextureViewDescriptor { dimension: Some(wgpu::TextureViewDimension::D2), base_array_layer: layer, array_layer_count: Some(1), base_mip_level: mip, mip_level_count: Some(1), ..Default::default() }) }
fn write(queue: &wgpu::Queue, texture: &wgpu::Texture, bytes: &[u8], (width, height, deep): (u32, u32, u32), row: u32) {
    queue.write_texture(texture.as_image_copy(), bytes, wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: Some(height) }, wgpu::Extent3d { width, height, depth_or_array_layers: deep });
}
fn halton(mut i: u64, b: u64) -> f32 { let (mut f, mut r) = (1.0, 0.0); while i > 0 { f /= b as f32; r += f * (i % b) as f32; i /= b; } r }
/// The matrix that undoes one, or itself where none does.
fn invert(m: &Mat) -> Mat {
    let mut a: [[f64; 8]; 4] = std::array::from_fn(|r| std::array::from_fn(|c| if c < 4 { f64::from(m[c][r]) } else { f64::from(u8::from(c - 4 == r)) }));
    for i in 0..4 {
        let Some(best) = (i..4).max_by(|x, y| a[*x][i].abs().total_cmp(&a[*y][i].abs())).filter(|r| a[*r][i] != 0.0) else { return *m };
        a.swap(i, best);
        let by = a[i][i]; for v in &mut a[i] { *v /= by; }
        for r in (0..4).filter(|r| *r != i) { let (k, row) = (a[r][i], a[i]); for (v, w) in a[r].iter_mut().zip(row) { *v -= k * w; } }
    }
    std::array::from_fn(|c| std::array::from_fn(|r| a[r][c + 4] as f32))
}
/// A tile of three-dimensional noise for clouds and haze: soft lumps in one channel, cells in the other.
fn noise_tile() -> Vec<u8> {
    const N: i32 = 32;
    let hash = |[x, y, z]: [i32; 3], s: i32| { let h = x.wrapping_mul(374_761_393) ^ y.wrapping_mul(668_265_263) ^ z.wrapping_mul(2_147_483_647) ^ s.wrapping_mul(1_274_126_177); let h = ((h ^ (h as u32 >> 13) as i32) as u32).wrapping_mul(1_103_515_245); f64::from(h ^ (h >> 16)) / 4_294_967_296.0 };
    let mix = |a: f64, b: f64, t: f64| a + (b - a) * t;
    let value = |at: [f64; 3], p: i32, s: i32| {
        let i = at.map(|v| v.floor() as i32);
        let f: [f64; 3] = std::array::from_fn(|k| { let t = at[k] - f64::from(i[k]); t * t * (3.0 - 2.0 * t) });
        let g = |a, b, c| hash([(i[0] + a) % p, (i[1] + b) % p, (i[2] + c) % p], s);
        let slice = |c| mix(mix(g(0, 0, c), g(1, 0, c), f[0]), mix(g(0, 1, c), g(1, 1, c), f[0]), f[1]);
        mix(slice(0), slice(1), f[2])
    };
    let cell = |at: [f64; 3], p: i32, s: i32| {
        let (i, mut best) = (at.map(|v| v.floor() as i32), 9.0f64);
        for n in 0..27 { let q = [i[0] + n / 9 - 1, i[1] + n / 3 % 3 - 1, i[2] + n % 3 - 1]; let w = q.map(|v| v.rem_euclid(p)); best = best.min((0..3).map(|k| (f64::from(q[k]) + hash(w, s + k as i32) - at[k]).powi(2)).sum()); }
        1.0 - best.sqrt().min(1.0)
    };
    (0..N * N * N).flat_map(|n| {
        let at = |k: f64| [n % N, n / N % N, n / N / N].map(|v| f64::from(v) / f64::from(N) * k);
        let soft = value(at(4.0), 4, 1) * 0.55 + value(at(8.0), 8, 2) * 0.3 + value(at(16.0), 16, 3) * 0.15;
        let cells = cell(at(4.0), 4, 11) * 0.65 + cell(at(8.0), 8, 21) * 0.35;
        [(255.0 * (soft * 0.62 + cells * 0.5).clamp(0.0, 1.0)).round() as u8, (255.0 * cells).round() as u8]
    }).collect()
}
fn at(shader_location: u32, floats: u32, offset: u64) -> wgpu::VertexAttribute { wgpu::VertexAttribute { format: if floats == 3 { wgpu::VertexFormat::Float32x3 } else { wgpu::VertexFormat::Float32x4 }, offset: offset * 4, shader_location } }

impl Cine {
    /// Begins the look, or says why this device cannot draw it. `tile` is the side in pixels of the
    /// surfaces made here: small where the processor draws.
    pub fn new(state: &RenderState, tile: u32) -> Result<Self, String> {
        let (device, limits) = (&state.device, state.device.limits());
        if state.adapter.get_info().backend == wgpu::Backend::Gl { return Err("it draws through OpenGL, which cannot run this look's programs".into()); }
        let hdr = state.adapter.get_texture_format_features(HDR);
        if !hdr.allowed_usages.contains(wgpu::TextureUsages::RENDER_ATTACHMENT) || !hdr.flags.contains(wgpu::TextureFormatFeatureFlags::FILTERABLE | wgpu::TextureFormatFeatureFlags::BLENDABLE) { return Err("it cannot keep light in floating-point pictures".into()); }
        if limits.max_sampled_textures_per_shader_stage < 14 || limits.max_color_attachments < 3 || limits.max_texture_array_layers < LAYERS.len() as u32 || limits.max_texture_dimension_2d < MAX_LAMPS as u32 * 3 { return Err("it cannot read or draw as many pictures at once as the look needs".into()); }
        tried(device, || {
            let head = include_str!("cine/head.wgsl");
            let module = |label, text: String| device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some(label), source: wgpu::ShaderSource::Wgsl(text.into()) });
            let ovens: String = LAYERS.iter().map(|(id, _)| format!("@fragment fn bake_{id}(v: Quad) -> Baked {{ let m = mottle(v.uv); return baked({id}(v.uv, m.x, m.y, m.z)); }}\n")).collect();
            let modules = Some((module("cine", [head, include_str!("cine/solid.wgsl"), include_str!("cine/light.wgsl")].concat()), module("bake", [head, include_str!("cine/bake.wgsl"), &ovens].concat())));
            let mips = tile.ilog2() + 1;
            let surfaces = [0, 1].map(|_| picture(device, (tile, tile), LAYERS.len() as u32, mips, PICTURE));
            let sampler = |u, compare: Option<wgpu::CompareFunction>, sharp| { let r = wgpu::AddressMode::Repeat; let v = if sharp { r } else { wgpu::AddressMode::ClampToEdge }; device.create_sampler(&wgpu::SamplerDescriptor { address_mode_u: u, address_mode_v: v, address_mode_w: v, mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, mipmap_filter: wgpu::MipmapFilterMode::Linear, compare, anisotropy_clamp: if sharp { 8 } else { 1 }, ..Default::default() }) };
            let (clamp, repeat) = (wgpu::AddressMode::ClampToEdge, wgpu::AddressMode::Repeat);
            let buffer = |size, usage| device.create_buffer(&wgpu::BufferDescriptor { label: Some("cine"), size, usage: usage | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
            let noise = picture(device, (32, 32), 32, 1, Fmt::Rg8Unorm);
            write(&state.queue, &noise, &noise_tile(), (32, 32, 32), 64);
            let (pano, lamps, tiles) = (picture(device, (512, 256), 1, 9, HDR), picture(device, (MAX_LAMPS as u32 * 3, 1), 1, 1, Fmt::Rgba32Float), picture(device, ((TILES[0] * PER_TILE) as u32, TILES[1] as u32), 1, 1, Fmt::R16Uint));
            let shapes = make_shapes().iter().map(|v| (device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some("shape"), contents: bytemuck::cast_slice(v), usage: wgpu::BufferUsages::VERTEX }), (v.len() / CORNER) as u32)).collect();
            Self {
                making: Making::Programs(0), modules, made: vec![], bakery: vec![], tile, bake_heights: None,
                #[cfg(test)] scratch_creations: 0,
                shapes, surface_views: [array_of(&surfaces[0]), array_of(&surfaces[1])], surfaces,
                samplers: [sampler(clamp, None, false), sampler(repeat, None, false), sampler(repeat, None, true), sampler(clamp, Some(wgpu::CompareFunction::LessEqual), false)],
                frame: buffer(FRAME, wgpu::BufferUsages::UNIFORM), turns: buffer(TURNS * TURN, wgpu::BufferUsages::UNIFORM), noise: seen(&noise), air: seen(&picture(device, (192, 96), 1, 1, HDR)), pano_view: seen(&pano), pano, around: seen(&picture(device, (32, 16), 1, 1, HDR)), roofs: seen(&picture(device, (512, 512), 1, 1, DEPTH)),
                meters: [0, 1].map(|_| seen(&picture(device, (1, 1), 1, 1, HDR))), lamp_table: LampTable::default(), lamps: (lamps.clone(), seen(&lamps)), tiles: (tiles.clone(), seen(&tiles)),
                level: usize::MAX, shadow_map: None, shadows: Default::default(), targets: None, picture: None, texture: None, sky_key: [i64::MIN; 4], roof_at: [0.0, 0.0, 1.0], count: 0, last: Default::default(), has_last: false, was_inside: false, last_now: 0.0,
            }
        })
    }
    pub fn ready(&self) -> bool { matches!(self.making, Making::Done) }
    /// Goes on with the making for a few milliseconds, or to the end. True once the look can be drawn.
    pub(crate) fn make(&mut self, state: &RenderState, all: bool, mut timing: Option<&mut PrepTiming>) -> Result<bool, String> {
        let from = Instant::now();
        while !self.ready() && (all || from.elapsed() < MAKE) {
            let stage = match self.making {
                Making::Programs(n) if n < PROGRAMS => PrepStage::Pipeline,
                Making::Programs(_) => PrepStage::BakePipeline,
                Making::Surfaces(_) => PrepStage::Surface,
                Making::Done => break,
            };
            let began = timing.is_some().then(Instant::now);
            let result = tried(&state.device, || self.one_more(state));
            if let (Some(t), Some(began)) = (timing.as_deref_mut(), began) { t.record(stage, began.elapsed()); }
            result?;
        }
        Ok(self.ready())
    }
    fn one_more(&mut self, state: &RenderState) {
        let Some((look, bake)) = &self.modules else { self.making = Making::Done; return };
        match self.making {
            Making::Programs(n) if n < PROGRAMS => { self.made.push(program(&state.device, look, n)); self.making = Making::Programs(n + 1); }
            Making::Programs(n) => {
                let k = n - PROGRAMS;
                let (entry, targets): (String, &[Fmt]) = match LAYERS.get(k) { Some((id, _)) => (format!("bake_{id}"), &[PICTURE, HDR]), None => (["relief", "smaller", "smaller"][k - LAYERS.len()].into(), if k == LAYERS.len() + 2 { &[HDR] } else { &[PICTURE] }) };
                self.bakery.push(cover(&state.device, bake, "quad", &entry, targets, None));
                self.making = if k == LAYERS.len() + 2 { Making::Surfaces(0) } else { Making::Programs(n + 1) };
            }
            Making::Surfaces(n) => {
                // The same cleared height target is used for each layer. Each submission reads
                // it for relief before the next layer writes it, on the same ordered queue.
                // Keep it only while making the material arrays, never for normal drawing.
                if self.bake_heights.is_none() {
                    self.bake_heights = Some(seen(&picture(&state.device, (self.tile, self.tile), 1, 1, HDR)));
                    #[cfg(test)] { self.scratch_creations += 1; }
                }
                self.surface(state, n, self.bake_heights.as_ref().expect("height scratch created"));
                if n + 1 < LAYERS.len() { self.making = Making::Surfaces(n + 1); }
                else {
                    self.bake_heights = None; self.making = Making::Done; self.modules = None;
                    let last = self.bakery.pop(); self.bakery = last.into_iter().collect();
                }
            }
            Making::Done => {}
        }
    }
    /// One layer of both maps, and its smaller copies.
    fn surface(&self, state: &RenderState, n: usize, heights: &View) {
        let (device, layer) = (&state.device, n as u32);
        let slope = (DEPTHS[n] * f64::from(self.tile) / (2.0 * LAYERS[n].1)) as f32;
        let slope = device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(&[slope, 0.0, 0.0, 0.0]), usage: wgpu::BufferUsages::UNIFORM });
        let mut e = device.create_command_encoder(&Default::default());
        draw_over(&mut e, &self.bakery[n], &[&one(&self.surfaces[0], layer, 0), heights], None, wgpu::LoadOp::Clear(wgpu::Color::BLACK));
        let relief = &self.bakery[LAYERS.len()];
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &relief.get_bind_group_layout(0), entries: &[wgpu::BindGroupEntry { binding: 0, resource: Res::TextureView(heights) }, wgpu::BindGroupEntry { binding: 1, resource: slope.as_entire_binding() }] });
        draw_over(&mut e, relief, &[&one(&self.surfaces[1], layer, 0)], Some(&group), wgpu::LoadOp::Clear(wgpu::Color::BLACK));
        for t in &self.surfaces { self.smaller(device, &mut e, &self.bakery[LAYERS.len() + 1], t, layer); }
        state.queue.submit([e.finish()]);
    }
    fn smaller(&self, device: &wgpu::Device, e: &mut wgpu::CommandEncoder, pipe: &wgpu::RenderPipeline, t: &wgpu::Texture, layer: u32) {
        for mip in 1..t.mip_level_count() {
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &pipe.get_bind_group_layout(0), entries: &[wgpu::BindGroupEntry { binding: 0, resource: Res::TextureView(&one(t, layer, mip - 1)) }, wgpu::BindGroupEntry { binding: 2, resource: Res::Sampler(&self.samplers[0]) }] });
            draw_over(e, pipe, &[&one(t, layer, mip)], Some(&group), wgpu::LoadOp::Clear(wgpu::Color::BLACK));
        }
    }
    /// Gives back what it draws into while another look is on: at a large window that is hundreds of
    /// megabytes of the card's memory. Its programs and surfaces stay, so it is back at once.
    pub fn rest(&mut self) { self.bake_heights = None; self.targets = None; self.shadow_map = None; self.level = usize::MAX; self.has_last = false; }
    fn set_level(&mut self, device: &wgpu::Device, n: usize) {
        if n == self.level { return; }
        let (was, now) = (LEVELS.get(self.level), &LEVELS[n]);
        if was.is_none_or(|w| w.shadow != now.shadow || w.cascades != now.cascades) {
            let t = picture(device, (now.shadow, now.shadow), now.cascades as u32, 1, DEPTH);
            self.shadow_map = Some((array_of(&t), (0..now.cascades as u32).map(|i| one(&t, i, 0)).collect()));
            for s in &mut self.shadows { s.stamp = [i64::MIN; 8]; }
        }
        self.level = n; self.targets = None;
    }
    fn set_size(&mut self, device: &wgpu::Device, size: (u32, u32), bloom: usize) {
        if self.targets.as_ref().is_some_and(|t| t.size == size) { return; }
        let p = |size, format| seen(&picture(device, size, 1, 1, format));
        let half = ((size.0 / 2).max(8), (size.1 / 2).max(8));
        let down = (0..bloom).map(|i| { let size = ((half.0 >> i).max(2), (half.1 >> i).max(2)); Target { view: p(size, HDR), size } }).collect();
        self.targets = Some(Targets { size, depth: p(size, DEPTH), color: p(size, PICTURE), normal: p(size, HDR), glow: p(size, HDR), hollow: [0, 1].map(|_| Target { view: p(half, PICTURE), size: half }), haze: p(half, HDR), lit: p(size, HDR), past: [0, 1].map(|_| p(size, HDR)), down });
        self.has_last = false;
    }
    /// Draws one picture and gives the image the window shows, or says why the device would not.
    pub fn draw(&mut self, state: &RenderState, set: &mut FineSet, size: (u32, u32), shot: &Shot) -> Result<TextureId, String> { let device = state.device.clone(); tried(&device, || self.frame(state, set, size, shot)) }
    fn frame(&mut self, state: &RenderState, set: &mut FineSet, size: (u32, u32), shot: &Shot) -> TextureId {
        let device = &state.device;
        let level = shot.level.min(LEVELS.len() - 1);
        self.set_level(device, level);
        let l = &LEVELS[level];
        let (w, h) = (((size.0 as f32 * l.scale).round() as u32).max(16), ((size.1 as f32 * l.scale).round() as u32).max(16));
        self.set_size(device, (w, h), l.bloom);
        self.count += 1;
        let (eye, ahead, indoor, half, count) = (shot.eye.at, shot.eye.ahead(), shot.indoor, shot.half.unwrap_or(0.0), self.count);
        let light = light_at(shot.hours, shot.sky);
        let dt = (shot.now - self.last_now).clamp(0.0, 0.5) as f32;
        self.last_now = shot.now;
        if self.was_inside != indoor.is_some() { self.has_last = false; self.was_inside = indoor.is_some(); set.changed = true; }
        // The colours of the hour: the sky's top and foot, the haze, the ground, and the light that throws shadows.
        let f = |v: f64| v as f32;
        let (clouds, night, day, height) = (light.clouds, light.night, light.day, light.sun[1].max(0.0));
        let wall = indoor.map_or([0.0; 3], |(_, c)| hex_rgb(c).map(|v| f(v.powf(2.2))));
        let room_light = [1.55f32, 1.48, 1.36];
        let dir = if indoor.is_some() { let v = [0.22f32, 0.95, 0.16]; let n = v.iter().map(|x| x * x).sum::<f32>().sqrt(); v.map(|x| x / n) } else { light.from.map(f) };
        let sun_now = if indoor.is_some() { room_light.map(|v| v * 1.5) } else { light.light.map(f) };
        let sky_top: [f64; 3] = if night > 0.5 { [0.012, 0.018, 0.034] } else { [0.55, 0.75, 1.15].map(|v| v * day * (1.0 - 0.45 * clouds) + 0.012) };
        let below = [0.050, 0.034, 0.020].map(|v| v * night * (0.7 + clouds));
        let grey = (0.55 + 0.75 * height) * day;
        let haze: [f64; 3] = std::array::from_fn(|i| (light.sun_light[i] * 0.045 + [0.30, 0.42, 0.60][i] * 1.1) * day * (1.0 - 0.35 * clouds) * (0.35 + 0.65 * (light.sun[1] * 1.4).max(0.0)) + below[i] * 0.9 + [0.006, 0.008, 0.014][i]);
        let ground: [f64; 3] = std::array::from_fn(|i| light.light[i] * light.from[1].max(0.0) * 0.075 + sky_top[i] * 0.16 + below[i] * 1.4);
        let time = shot.time;
        let snow = light.snow > 0.0;
        // Shadows: three squares of light, the nearest the sharpest. The far ones are drawn less often.
        let lens = half * shot.aspect.max(1.0);
        let sizes = match (indoor, half > 0.0) { (Some((r, _)), _) => [r[0].max(r[2]) * 0.62; 3], (_, true) => [lens * 0.42, lens * 1.05, lens * 1.7], _ => [13.0, 48.0, 190.0] };
        let cascades = if indoor.is_some() { 1 } else { l.cascades };
        let mut cast = Vec::new();
        for (i, r) in sizes.into_iter().enumerate().take(cascades) {
            let c = match indoor { Some((room, _)) => [room[0] / 2.0, 1.5, room[2] / 2.0], None if half > 0.0 => [shot.focus.0 as f32, 0.0, shot.focus.1 as f32], None => std::array::from_fn(|k| eye[k] + ahead[k] * r * 0.72 * if k == 1 { 0.3 } else { 1.0 }) };
            let coarse = |v: f32, by: f32| (v / by).round() as i64;
            let stamp = [coarse(dir[0], 0.001), coarse(dir[1], 0.001), coarse(dir[2], 0.001), coarse(r, 0.1), if i == 0 { count } else { count / (i as u64 * l.every_shadow) } as i64, coarse(c[0], r * 0.02), coarse(c[1], r * 0.02), coarse(c[2], r * 0.02)];
            if set.changed || stamp != self.shadows[i].stamp { self.shadows[i] = shadow(dir, c, r, if indoor.is_some() { 12.0 } else { (r * 1.5).max(160.0) }, l.shadow, stamp); cast.push(i); }
        }
        let roofs = set.changed && indoor.is_none();
        let mut roof_m = Mat::default();
        if roofs {
            let b = set.blocks.iter().fold([f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY], |b, c| [b[0].min(c.bounds.x0), b[1].min(c.bounds.z0), b[2].max(c.bounds.x1), b[3].max(c.bounds.z1)]);
            let [x0, z0, x1, z1] = if b[2] < b[0] { [eye[0] - 200.0, eye[2] - 200.0, eye[0] + 200.0, eye[2] + 200.0] } else { b.map(f) };
            let s = (x1 - x0).max(z1 - z0);
            self.roof_at = [x0, z0, 1.0 / s];
            roof_m[0][0] = 2.0 / s; roof_m[3][0] = -1.0 - 2.0 * x0 / s; roof_m[2][1] = 2.0 / s; roof_m[3][1] = -1.0 - 2.0 * z0 / s; roof_m[1][2] = -2.0 / ROOF_TOP; roof_m[3][2] = 1.0; roof_m[3][3] = 1.0;
        }
        set.changed = false;
        // The lamps nearest the eye that are in view, and for each part of the picture the ones that reach it.
        let near = Seen { view_proj: shot.eye.flat(), eye: eye.map(f64::from), focus: [shot.focus.0, shot.focus.1], half: f64::from(half), night };
        let lamps = if indoor.is_some() { self.lamp_table.sort(set.room_lamps.iter().chain(shot.lamps), &near) } else { self.lamp_table.sort(set.blocks.iter().flat_map(|b| &b.lamps).chain(shot.lamps), &near) };
        if lamps > 0 { write(&state.queue, &self.lamps.0, bytemuck::cast_slice(&self.lamp_table.data[..lamps * 12]), (lamps as u32 * 3, 1, 1), lamps as u32 * 48); }
        write(&state.queue, &self.tiles.0, bytemuck::cast_slice(&self.lamp_table.tiles), ((TILES[0] * PER_TILE) as u32, TILES[1] as u32, 1), (TILES[0] * PER_TILE * 2) as u32);
        // Every frame is drawn a fraction of a pixel aside; the settled picture is their average.
        let jitter = [halton(count % 16 + 1, 2) - 0.5, halton(count % 16 + 1, 3) - 0.5];
        let mut jittered = shot.eye.view_proj;
        for c in &mut jittered { c[0] += 2.0 * jitter[0] / w as f32 * c[3]; c[1] += 2.0 * jitter[1] / h as f32 * c[3]; }
        let inside = |a: f64, b: f64| f(if indoor.is_some() { a } else { b });
        let air = shot.theme.map_or([1.0; 3], |t| t.air.map(|v| v * t.glow));
        let row = |v: [f32; 3], w: f32| [v[0], v[1], v[2], w];
        let mut frame: Vec<f32> = Vec::with_capacity(FRAME as usize / 4);
        for m in [&shot.eye.view_proj, &jittered, &invert(&jittered), &self.last].into_iter().chain((0..3).map(|i| &self.shadows[i.min(cascades - 1)].m)) { frame.extend(m.as_flattened()); }
        for i in 0..3 { let s = &self.shadows[i.min(cascades - 1)]; frame.extend([s.texel, s.range, 1.0 / l.shadow as f32, 0.0]); }
        frame.extend(material_table().as_flattened()); frame.extend(front_table().as_flattened());
        frame.extend([
            row(eye, time), row(ahead, half), [1.0 / w as f32, 1.0 / h as f32, (count % 64) as f32, f32::from(u8::from(self.has_last))], [jitter[0], jitter[1], (count % 4096) as f32, f32::from(u8::from(time != 0.0))],
            [inside(0.55, night), inside(0.0, light.wet), inside(0.0, light.snow), inside(1.0, 0.0)], row(light.sun.map(f), f(night)), row(light.moon.map(f), f(clouds)), row(light.sun_power.map(f), f(light.mist)),
            row(if night > 0.5 { [0.10, 0.125, 0.18] } else { light.sun_light.map(f) }, f((light.mist * 1.6 + 0.28).min(1.0))), row(sky_top.map(|v| f(v * (1.0 - 0.25 * clouds) + grey * clouds * 0.5)), f(light.see_far)), row(below.map(f), if half > 0.0 { 0.0 } else { l.contact }), row(haze.map(f), inside(0.55, light.soft)),
            [time * 0.004 + shot.sky.map_or(4.0, |s| s.wind as f32) * 0.0004 * time, time * 0.0017, inside(0.0035, light.haze), inside(0.02, light.haze_fall)], row(dir, cascades as f32), row(sun_now, l.taps), row(sun_now.map(|v| v * inside(0.10, 1.0)), l.haze),
            row(if indoor.is_some() { [0.03, 0.03, 0.028] } else { haze.map(|v| f(v * 0.55)) }, if night > 0.3 || indoor.is_some() { lamps.min(8) as f32 } else { 0.0 }), row(ground.map(f), l.mirror), row(indoor.map_or([1.0; 3], |r| r.0), l.hollow), row(room_light, shot.zoom), row(wall, 6.0),
            [self.roof_at[0], self.roof_at[1], self.roof_at[2], self.roof_at[2]], row(std::array::from_fn(|i| f(haze[i]) * if snow { 1.6 } else { 1.5 } + sun_now[i] * 0.05 + 0.02), f32::from(u8::from(snow))), row(air.map(|v| f(v) * inside(1.12, light.lift)), inside(0.2, night)),
            [if self.has_last { 1.0 - (-dt * 1.8).exp() } else { 1.0 }, inside(0.35, 0.10), inside(1.6, 2.6), ROOF_TOP],
        ].as_flattened());
        state.queue.write_buffer(&self.frame, 0, bytemuck::cast_slice(&frame));
        let t = self.targets.as_ref().expect("the pictures were just made");
        let turn = |i: u64, m: &Mat, a: [f32; 4]| { let mut v = [0.0f32; 20]; v[..16].copy_from_slice(m.as_flattened()); v[16..].copy_from_slice(&a); state.queue.write_buffer(&self.turns, i * TURN, bytemuck::cast_slice(&v)); };
        for i in &cast { turn(*i as u64, &self.shadows[*i].m, [0.0; 4]); }
        if roofs { turn(ROOF, &roof_m, [0.0; 4]); }
        let none = Mat::default();
        turn(STAYS, &none, [0.0; 4]); turn(GOES, &none, [1.0, 0.0, 0.0, 0.0]);
        let step = |s: (u32, u32)| [1.0 / s.0 as f32, 1.0 / s.1 as f32];
        let hs = step(t.hollow[0].size);
        turn(SMOOTH, &none, [hs[0], 0.0, 0.0, 0.0]); turn(SMOOTH + 1, &none, [0.0, hs[1], 0.0, 0.0]);
        for (i, d) in t.down.iter().enumerate() { let from = step(if i == 0 { (w, h) } else { t.down[i - 1].size }); turn(DOWN + i as u64, &none, [from[0], from[1], f32::from(u8::from(i == 0)), 0.0]); if i > 0 { let s = step(d.size); turn(UP + i as u64 - 1, &none, [s[0], s[1], 0.9, 0.0]); } }

        let mut stats = Stats { size: (w, h), blocks: if indoor.is_some() { 0 } else { set.blocks.len() }, ..Stats::default() };
        let mut e = device.create_command_encoder(&Default::default());
        let clear = wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT);
        let (now, then) = ((count % 2) as usize, (count % 2 ^ 1) as usize);
        let over = |e: &mut wgpu::CommandEncoder, p: P, onto: &View, turn: u64, source: Option<&View>, load| draw_over(e, &self.made[p as usize].pipe, &[onto], Some(&self.group(device, p, turn, source, then, now)), load);
        // The sky, when the hour or the weather is not the one it was made for.
        let key = [(shot.hours * 100.0).round() as i64, (clouds * 100.0).round() as i64, (light.mist * 100.0).round() as i64, (time / 45.0).floor() as i64];
        if key != self.sky_key {
            over(&mut e, P::Air, &self.air, 0, None, clear); over(&mut e, P::Panorama, &one(&self.pano, 0, 0), 0, None, clear);
            self.smaller(device, &mut e, &self.bakery[0], &self.pano, 0);
            over(&mut e, P::Irradiance, &self.around, 0, None, clear);
        }
        let shadow_views = &self.shadow_map.as_ref().expect("the shadows were just made").1;
        for &i in &cast { self.solids(device, &mut e, set, &Onto { colors: &[], depth: &shadow_views[i], pipes: [P::Shadow, P::ShadowLeafy], turns: [i as u64; 2], view: Some(self.shadows[i].m), indoor: indoor.is_some(), moving: true, skip: if indoor.is_some() { &[Fine::Box as usize] } else if i == 0 { &[] } else { &[Fine::Turf as usize] } }, None); }
        if roofs { self.solids(device, &mut e, set, &Onto { colors: &[], depth: &self.roofs, pipes: [P::Roofs; 2], turns: [ROOF; 2], view: None, indoor: false, moving: false, skip: &LEAFY }, None); }
        // What every pixel is.
        self.solids(device, &mut e, set, &Onto { colors: &[&t.color, &t.normal, &t.glow], depth: &t.depth, pipes: [P::Solid, P::Leafy], turns: [STAYS, GOES], view: Some(shot.eye.view_proj), indoor: indoor.is_some(), moving: true, skip: &[] }, Some(&mut stats));
        over(&mut e, P::Hollow, &t.hollow[0].view, 0, None, clear); over(&mut e, P::Smooth, &t.hollow[1].view, SMOOTH, Some(&t.hollow[0].view), clear); over(&mut e, P::Smooth, &t.hollow[0].view, SMOOTH + 1, Some(&t.hollow[1].view), clear);
        over(&mut e, P::Haze, &t.haze, 0, None, clear); over(&mut e, P::Light, &t.lit, 0, None, clear);
        if let Some(d) = set.drops.as_ref().filter(|d| d.count > 0 && indoor.is_none()) {
            let mut pass = begin(&mut e, &[&t.lit], Some((&t.depth, wgpu::LoadOp::Load)), wgpu::LoadOp::Load);
            pass.set_pipeline(&self.made[P::Drops as usize].pipe); pass.set_bind_group(0, &self.group(device, P::Drops, 0, None, then, now), &[]);
            pass.set_vertex_buffer(0, self.shapes[0].0.slice(..)); pass.set_vertex_buffer(1, d.buffer.slice(..)); pass.draw(0..self.shapes[0].1, 0..d.count);
            stats.instances += d.count; stats.draws += 1;
        }
        over(&mut e, P::Settle, &t.past[now], 0, Some(&t.lit), clear);
        for (i, d) in t.down.iter().enumerate() { over(&mut e, P::Down, &d.view, DOWN + i as u64, Some(if i == 0 { &t.past[now] } else { &t.down[i - 1].view }), clear); }
        over(&mut e, P::Meter, &self.meters[now], 0, t.down.last().map(|d| &d.view), clear);
        for i in (1..t.down.len()).rev() { over(&mut e, P::Up, &t.down[i - 1].view, UP + i as u64 - 1, Some(&t.down[i].view), wgpu::LoadOp::Load); }
        let fresh = self.picture.as_ref().is_none_or(|p| p.0 != size);
        let shown = if fresh { seen(&picture(device, size, 1, 1, PICTURE)) } else { self.picture.as_ref().expect("a picture").1.clone() };
        over(&mut e, P::Film, &shown, 0, Some(&t.past[now]), clear);
        state.queue.submit([e.finish()]);
        if fresh {
            let id = match self.texture { Some(id) => { state.renderer.write().update_egui_texture_from_wgpu_texture(device, &shown, wgpu::FilterMode::Linear, id); id } None => state.renderer.write().register_native_texture(device, &shown, wgpu::FilterMode::Linear) };
            self.texture = Some(id); self.picture = Some((size, shown, id));
        }
        self.sky_key = key; self.last = shot.eye.view_proj; self.has_last = true; set.stats = stats;
        self.picture.as_ref().expect("a picture").2
    }
    /// What a program reads, as it is now. `then` and `now` say which of the two kept pictures is the last one.
    fn group(&self, device: &wgpu::Device, p: P, turn: u64, source: Option<&View>, then: usize, now: usize) -> wgpu::BindGroup {
        let program = &self.made[p as usize];
        let t = self.targets.as_ref().expect("pictures to read");
        let film = matches!(p, P::Film);
        let entries: Vec<_> = program.reads.iter().map(|&binding| wgpu::BindGroupEntry { binding, resource: match binding {
            0 => self.frame.as_entire_binding(), 1 => Res::Buffer(wgpu::BufferBinding { buffer: &self.turns, offset: turn * TURN, size: wgpu::BufferSize::new(80) }),
            2 => Res::Sampler(&self.samplers[0]), 3 => Res::Sampler(&self.samplers[1]), 4 => Res::Sampler(&self.samplers[2]), 5 => Res::Sampler(&self.samplers[3]),
            n => Res::TextureView(match n { 6 => &self.surface_views[0], 7 => &self.surface_views[1], 8 => &self.noise, 9 => &self.air, 10 => &self.pano_view, 11 => &self.around, 12 => &t.depth, 13 => &t.normal, 14 => &t.color, 15 => &t.glow, 16 => &t.hollow[0].view, 17 => &t.haze,
                18 => &self.shadow_map.as_ref().expect("shadows to read").0, 19 => &self.lamps.1, 20 => &self.tiles.1, 21 => &t.past[then], 23 => &self.roofs, 24 => &t.down[0].view, 25 => &self.meters[if film { now } else { then }], _ => source.expect("a picture to work on") }),
        } }).collect();
        device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &program.layout, entries: &entries })
    }
    /// Draws the solids into something: the blocks its view can see, or the room, then what goes about.
    fn solids(&self, device: &wgpu::Device, e: &mut wgpu::CommandEncoder, set: &FineSet, to: &Onto, mut stats: Option<&mut Stats>) {
        let view: Option<[f32; 16]> = to.view.map(|m| std::array::from_fn(|i| m[i / 4][i % 4]));
        let blocks: Vec<&Block> = if to.indoor { vec![] } else { set.blocks.iter().filter(|b| view.as_ref().is_none_or(|v| !out_of_view(v, &b.bounds))).collect() };
        if let Some(s) = &mut stats { s.blocks_in_view = blocks.len(); }
        let groups: Vec<_> = to.pipes.iter().flat_map(|p| to.turns.map(|t| self.group(device, *p, t, None, 0, 0))).collect();
        let mut pass = begin(e, to.colors, Some((to.depth, wgpu::LoadOp::Clear(1.0))), wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT));
        for (k, (shape, corners)) in self.shapes.iter().enumerate().filter(|(k, _)| !to.skip.contains(k)) {
            let leafy = usize::from(LEAFY.contains(&k));
            pass.set_pipeline(&self.made[to.pipes[leafy] as usize].pipe);
            pass.set_vertex_buffer(0, shape.slice(..));
            for goes in 0..=usize::from(to.moving) {
                let lists: Vec<&List> = if goes == 1 { set.live[k].iter().collect() } else if to.indoor { set.room[k].iter().collect() } else { blocks.iter().filter_map(|b| b.lists[k].as_ref()).collect() };
                if lists.is_empty() { continue; }
                pass.set_bind_group(0, &groups[leafy * 2 + goes], &[]);
                for l in lists.into_iter().filter(|l| l.count > 0) {
                    pass.set_vertex_buffer(1, l.buffer.slice(..));
                    pass.draw(0..*corners, 0..l.count);
                    if let Some(s) = &mut stats { s.instances += l.count; s.draws += 1; }
                }
            }
        }
    }
}
/// Where solids are drawn to and which of them. The two pipes are for closed solids and for leaves, the
/// two turns for what stays and for what goes about.
struct Onto<'a> { colors: &'a [&'a View], depth: &'a View, pipes: [P; 2], turns: [u64; 2], view: Option<Mat>, indoor: bool, moving: bool, skip: &'a [usize] }
/// The size of the shaders' `Frame`: seven matrices, three shadow sizes, both tables, and 25 rows.
const FRAME: u64 = 7 * 64 + (3 + 40 + 40 + 25) * 16;
/// One square of the sun's shadow: a box of light about a point, held to whole texels so that its edge
/// does not crawl when the camera moves.
fn shadow(dir: V3, centre: V3, r: f32, deep: f32, n: u32, stamp: [i64; 8]) -> Shadow {
    let step = 2.0 * r / n as f32;
    let mut v = look_up(dir, [0.0; 3], if dir[1].abs() > 0.98 { [0.0, 0.0, 1.0] } else { [0.0, 1.0, 0.0] });
    let c: V3 = std::array::from_fn(|k| (0..3).map(|i| v[i][k] * centre[i]).sum());
    v[3] = [-(c[0] / step).round() * step, -(c[1] / step).round() * step, -c[2] - deep, 1.0];
    Shadow { m: mul(&ortho(r, r, 0.0, deep * 2.0), &v), texel: step, range: deep * 2.0, stamp }
}
fn begin<'e>(e: &'e mut wgpu::CommandEncoder, colors: &[&View], depth: Option<(&View, wgpu::LoadOp<f32>)>, load: wgpu::LoadOp<wgpu::Color>) -> wgpu::RenderPass<'e> {
    let colors: Vec<_> = colors.iter().map(|v| Some(wgpu::RenderPassColorAttachment { view: v, depth_slice: None, resolve_target: None, ops: wgpu::Operations { load, store: wgpu::StoreOp::Store } })).collect();
    e.begin_render_pass(&wgpu::RenderPassDescriptor { label: None, color_attachments: &colors, depth_stencil_attachment: depth.map(|(view, load)| wgpu::RenderPassDepthStencilAttachment { view, depth_ops: Some(wgpu::Operations { load, store: wgpu::StoreOp::Store }), stencil_ops: None }), timestamp_writes: None, occlusion_query_set: None, multiview_mask: None })
}
fn draw_over(e: &mut wgpu::CommandEncoder, pipe: &wgpu::RenderPipeline, onto: &[&View], group: Option<&wgpu::BindGroup>, load: wgpu::LoadOp<wgpu::Color>) {
    let mut pass = begin(e, onto, None, load);
    pass.set_pipeline(pipe);
    if let Some(g) = group { pass.set_bind_group(0, g, &[]); }
    pass.draw(0..3, 0..1);
}
/// A program that covers a whole picture.
fn cover(device: &wgpu::Device, module: &wgpu::ShaderModule, vs: &str, fs: &str, formats: &[Fmt], blend: Option<wgpu::BlendState>) -> wgpu::RenderPipeline {
    let targets: Vec<_> = formats.iter().map(|f| Some(wgpu::ColorTargetState { format: *f, blend, write_mask: wgpu::ColorWrites::ALL })).collect();
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor { label: Some(fs), layout: None, vertex: wgpu::VertexState { module, entry_point: Some(vs), compilation_options: Default::default(), buffers: &[] }, primitive: Default::default(), depth_stencil: None, multisample: Default::default(), fragment: Some(wgpu::FragmentState { module, entry_point: Some(fs), compilation_options: Default::default(), targets: &targets }), multiview_mask: None, cache: None })
}
fn program(device: &wgpu::Device, module: &wgpu::ShaderModule, n: usize) -> Program {
    if let Some(&(fs, reads, format, blend)) = PASSES.get(n) { let pipe = cover(device, module, if fs == "film_fs" { "quad_up" } else { "quad" }, fs, &[format], blend); return Program { layout: pipe.get_bind_group_layout(0), pipe, reads }; }
    let is = |p: P| n == p as usize;
    let (shades, falls, closed) = (is(P::Shadow) || is(P::ShadowLeafy) || is(P::Roofs), is(P::Drops), !(is(P::Leafy) || is(P::ShadowLeafy)));
    let (vs, fs, reads, formats): (_, _, &'static [u32], &[Fmt]) = if shades { ("depth_vs", "depth_fs", &[0, 1, 4, 6], &[]) } else if falls { ("drops_vs", "drops_fs", &[0], &[HDR]) } else { ("solid_vs", "solid_fs", &[0, 1, 4, 6, 7], &[PICTURE, HDR, HDR]) };
    let targets: Vec<_> = formats.iter().map(|f| Some(wgpu::ColorTargetState { format: *f, blend: falls.then_some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING), write_mask: wgpu::ColorWrites::ALL })).collect();
    let corner = [at(0, 3, 0), at(5, 4, 3), at(6, 3, 7)];
    let instance = [at(1, 3, 0), at(2, 3, 3), at(3, 4, 6), at(4, 4, 10)];
    let buffers = [Some(wgpu::VertexBufferLayout { array_stride: CORNER as u64 * 4, step_mode: wgpu::VertexStepMode::Vertex, attributes: &corner }), Some(wgpu::VertexBufferLayout { array_stride: STRIDE as u64 * 4, step_mode: wgpu::VertexStepMode::Instance, attributes: &instance })];
    let pipe = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(vs), layout: None, vertex: wgpu::VertexState { module, entry_point: Some(vs), compilation_options: Default::default(), buffers: &buffers },
        // Drawn upside down, what is wound one way is seen wound the other; the roofs are looked at from below.
        primitive: wgpu::PrimitiveState { front_face: if is(P::Roofs) { wgpu::FrontFace::Ccw } else { wgpu::FrontFace::Cw }, cull_mode: (closed && !falls).then_some(wgpu::Face::Back), ..Default::default() },
        depth_stencil: Some(wgpu::DepthStencilState { format: DEPTH, depth_write_enabled: Some(!falls), depth_compare: Some(wgpu::CompareFunction::LessEqual), stencil: Default::default(), bias: if is(P::Shadow) || is(P::ShadowLeafy) { wgpu::DepthBiasState { constant: 3, slope_scale: 1.6, clamp: 0.0 } } else { Default::default() } }),
        multisample: Default::default(), fragment: Some(wgpu::FragmentState { module, entry_point: Some(fs), compilation_options: Default::default(), targets: &targets }), multiview_mask: None, cache: None,
    });
    Program { layout: pipe.get_bind_group_layout(0), pipe, reads }
}
#[cfg(test)]
mod tests {
    use super::*;
    use liminal_city::cine::materials::layer;
    #[test]
    fn preparation_timing_keeps_operation_counts_and_maxima_separate() {
        let mut t = PrepTiming::default();
        t.record(PrepStage::Initial, Duration::from_micros(19));
        t.record(PrepStage::Pipeline, Duration::from_micros(110));
        t.record(PrepStage::Pipeline, Duration::from_micros(30));
        t.record(PrepStage::BakePipeline, Duration::from_micros(45));
        t.record(PrepStage::Surface, Duration::from_micros(80));
        let counts = t.stages.map(|s| (s.count, s.sum_us, s.max_us));
        assert_eq!(counts, [(1, 19, 19), (2, 140, 110), (1, 45, 45), (1, 80, 80)]);
    }
    // This explicitly invoked integration test uses the real material shaders, queue and
    // readback. Ordinary cross-platform tests remain device-independent.
    #[test]
    #[ignore = "requires a real Vulkan graphics adapter (CI uses Mesa software Vulkan)"]
    fn cinematic_material_scratch_reuse_preserves_every_texel() {
        use eframe::egui_wgpu::{RendererOptions, WgpuConfiguration};
        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        desc.backends = wgpu::Backends::VULKAN;
        let instance = wgpu::Instance::new(desc);
        let state = pollster::block_on(RenderState::create(&WgpuConfiguration::default(), &instance, None, RendererOptions::default()))
            .expect("a functioning test adapter and device");
        let info = state.adapter.get_info();
        assert_eq!(info.backend, wgpu::Backend::Vulkan);
        println!("MATERIAL_SCRATCH_ADAPTER name={:?} device_type={:?} driver={:?} driver_info={:?}", info.name, info.device_type, info.driver, info.driver_info);
        for tile in [256, 1024] { material_scratch_pairs(&state, tile); }
    }
    fn material_scratch_pairs(state: &RenderState, tile: u32) {
        use sha2::{Digest, Sha256};
        let wait = || { state.device.poll(wgpu::PollType::Wait { submission_index: None, timeout: Some(Duration::from_secs(30)) }).expect("material work completes"); };
        let read = |cine: &Cine| -> Vec<u8> {
            // Collect active texels only, never compare unused row padding or read profile data.
            let mut spans = Vec::new();
            let mut total = 0u64;
            for which in 0..cine.surfaces.len() {
                for layer in 0..LAYERS.len() as u32 {
                    for mip in 0..cine.surfaces[which].mip_level_count() {
                        let side = (tile >> mip).max(1);
                        let row = side * 4; // both production material arrays are RGBA8
                        let pitch = row.div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
                        spans.push((which, layer, mip, side, row, pitch, total));
                        total += u64::from(pitch) * u64::from(side);
                    }
                }
            }
            assert_eq!(spans.len(), 2 * LAYERS.len() * (tile.ilog2() as usize + 1));
            let out = state.device.create_buffer(&wgpu::BufferDescriptor { label: Some("material equality test"), size: total, usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
            let mut e = state.device.create_command_encoder(&Default::default());
            for &(which, layer, mip, side, _, pitch, offset) in &spans {
                e.copy_texture_to_buffer(
                    wgpu::TexelCopyTextureInfo { texture: &cine.surfaces[which], mip_level: mip, origin: wgpu::Origin3d { x: 0, y: 0, z: layer }, aspect: wgpu::TextureAspect::All },
                    wgpu::TexelCopyBufferInfo { buffer: &out, layout: wgpu::TexelCopyBufferLayout { offset, bytes_per_row: Some(pitch), rows_per_image: Some(side) } },
                    wgpu::Extent3d { width: side, height: side, depth_or_array_layers: 1 });
            }
            state.queue.submit([e.finish()]);
            let (tx, rx) = std::sync::mpsc::channel();
            out.slice(..).map_async(wgpu::MapMode::Read, move |r| { let _ = tx.send(r); });
            wait();
            rx.recv_timeout(Duration::from_secs(5)).expect("map callback").expect("read buffer");
            let mapped = out.slice(..).get_mapped_range().expect("mapped material bytes");
            let mut pixels = Vec::new();
            let mut nonuniform = [false; 2];
            for &(which, _, mip, side, row, pitch, offset) in &spans {
                let begin = pixels.len();
                for y in 0..side as usize {
                    let from = offset as usize + y * pitch as usize;
                    pixels.extend_from_slice(&mapped[from..from + row as usize]);
                }
                if mip == 0 {
                    let layer = &pixels[begin..];
                    nonuniform[which] |= layer.chunks_exact(4).any(|px| px != &layer[..4]);
                }
            }
            drop(mapped); out.unmap();
            let expected = (0..=tile.ilog2()).map(|m| { let s = (tile >> m).max(1) as usize; s * s * 4 }).sum::<usize>() * 2 * LAYERS.len();
            assert_eq!(pixels.len(), expected);
            assert_eq!(nonuniform, [true, true], "each actual material array must contain varying base texels");
            pixels
        };
        let bake = |reuse: bool, pause_midway: bool| -> (Vec<u8>, u128, usize) {
            let mut cine = Cine::new(state, tile).expect("real Cinematic materials");
            // COPY_SRC is test-only and identical for both variants; production usage is unchanged.
            cine.surfaces = [0, 1].map(|_| state.device.create_texture(&wgpu::TextureDescriptor {
                label: Some("copyable material test array"),
                size: wgpu::Extent3d { width: tile, height: tile, depth_or_array_layers: LAYERS.len() as u32 },
                mip_level_count: tile.ilog2() + 1, sample_count: 1, dimension: wgpu::TextureDimension::D2,
                format: PICTURE, usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC, view_formats: &[]
            }));
            cine.surface_views = [array_of(&cine.surfaces[0]), array_of(&cine.surfaces[1])];
            // Exclude device and pipeline creation from the material-operation timing.
            while matches!(cine.making, Making::Programs(_)) { tried(&state.device, || cine.one_more(state)).expect("build actual pipeline"); }
            state.queue.submit([]); wait();
            let began = Instant::now();
            while !cine.ready() {
                tried(&state.device, || cine.one_more(state)).expect("bake actual material");
                if !reuse { cine.bake_heights = None; } // original per-layer lifetime, no alternate shader path
                if pause_midway && matches!(cine.making, Making::Surfaces(8)) {
                    assert!(cine.bake_heights.is_some());
                    cine.rest();
                    assert!(cine.bake_heights.is_none(), "leaving a partly prepared look releases scratch");
                }
            }
            wait();
            let time = began.elapsed().as_micros();
            assert!(cine.bake_heights.is_none(), "scratch must not survive finished materials");
            let count = cine.scratch_creations;
            assert_eq!(count, if !reuse { LAYERS.len() } else if pause_midway { 2 } else { 1 });
            (read(&cine), time, count)
        };
        // One warm-up of each path, then 3 alternating paired trials on the same device.
        let (warm_a, _, _) = bake(false, false);
        let (warm_b, _, _) = bake(true, false);
        assert!(warm_a == warm_b, "warm-up material bytes differ");
        drop(warm_b);
        let (resumed, _, _) = bake(true, true);
        assert!(resumed == warm_a, "resumed setup changes material bytes");
        drop(resumed);
        for pair in 0..3 {
            let (a, b) = if pair % 2 == 0 { let a = bake(false, false); let b = bake(true, false); (a, b) } else { let b = bake(true, false); let a = bake(false, false); (a, b) };
            assert!(a.0 == b.0 && a.0 == warm_a, "material texels differ in pair {}", pair + 1);
            println!("MATERIAL_SCRATCH_PAIR tile={tile} pair={} order={} fresh_us={} reuse_us={} fresh_creations={} reuse_creations={} matched_bytes={} sha256={}",
                pair + 1, if pair % 2 == 0 { "AB" } else { "BA" }, a.1, b.1, a.2, b.2, a.0.len(), Sha256::digest(&a.0).iter().map(|b| format!("{b:02x}")).collect::<String>());
        }
    }
    #[test]
    fn a_matrix_and_its_inverse_undo_each_other() {
        let m = mul(&crate::view3d::perspective(1.2, 1.6, 0.25, 400.0), &crate::view3d::look_at([3.0, 2.0, 9.0], [0.0, 1.0, 0.0]));
        for (c, col) in mul(&m, &invert(&m)).iter().enumerate() { for (r, v) in col.iter().enumerate() { assert!((v - f32::from(u8::from(c == r))).abs() < 1e-3, "{c} {r}: {v}"); } }
    }
    #[test]
    fn the_noise_repeats_nothing_and_fills_its_range() { let n = noise_tile(); assert_eq!(n.len(), 65536); let (lo, hi) = n.iter().step_by(2).fold((255, 0), |a, v| (a.0.min(*v), a.1.max(*v))); assert!(lo < 80 && hi > 170, "{lo} to {hi}"); }
    #[test]
    fn the_shaders_are_whole_and_know_the_leaves() {
        // The numbers the shaders name outright.
        let table = material_table();
        assert_eq!(table[8][0] as usize, layer("leaves").unwrap()); assert_eq!((table[1][0] as usize, table[4][0] as usize, table[11][0] as usize), (0, layer("stucco").unwrap(), layer("asphalt").unwrap()));
        for (id, _) in LAYERS { assert!(include_str!("cine/bake.wgsl").contains(&format!("fn {id}(uv: vec2f, big: f32, mid: f32, fine: f32)")), "{id}"); }
    }
}
