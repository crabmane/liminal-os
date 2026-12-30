//! The 3D renderer: src/ui/city/gl.mjs on wgpu. Instanced low-poly solids, flat shading, fog, lit
//! windows and an off-screen picture that is blown up to the window, or drawn larger and scaled down.
//! `Gpu` holds what every view shares; each view keeps a `Set` of its own, so changing between the
//! station, the colony and the city builds nothing again. The picture is a texture the window shows as
//! an image, so the same picture can be read back in a test.
use crate::view3d::{Eye, Mat};
use bytemuck::{Pod, Zeroable};
use eframe::egui::TextureId;
use eframe::egui_wgpu::RenderState;
use eframe::wgpu::{self, util::DeviceExt};
use liminal_city::atmosphere::Env;
use liminal_city::cull::{out_of_view, Bounds};
use liminal_colony::scene::Sky;
use liminal_station::solid::{unit, Mesh, STRIDE};

pub(crate) const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
pub(crate) const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
/// The largest side of a picture. Every device wgpu runs on takes this much.
const MOST: u32 = 8192;
#[derive(Clone, Copy, Pod, Zeroable)]
#[repr(C)]
struct Frame { view_proj: Mat, cam: [f32; 4], sun: [f32; 4], sun_color: [f32; 4], ambient: [f32; 4], fog: [f32; 4], zenith: [f32; 4], look: [f32; 4] }
/// The light and the air of an hour and its weather.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Air { pub sun: [f32; 3], pub sun_color: [f32; 3], pub ambient: [f32; 3], pub fog: [f32; 3], pub zenith: [f32; 3], pub density: f32, pub night: f32, /** Rain on the streets, 0 to 1. */ pub wet: f32 }
/// The station has no hour of its own: it is always this evening.
pub const EVENING: Air = Air { sun: [0.42, 0.78, 0.46], sun_color: [0.62, 0.52, 0.5], ambient: [0.5, 0.48, 0.62], fog: [0.36, 0.29, 0.46], zenith: [0.1, 0.09, 0.24], density: 0.0085, night: 0.75, wet: 0.0 };
fn three(v: [f64; 3]) -> [f32; 3] { v.map(|x| x as f32) }
impl From<&Env> for Air {
    fn from(e: &Env) -> Self { Self { sun: three(e.sun), sun_color: three(e.sun_color), ambient: three(e.ambient), fog: three(e.fog), zenith: three(e.zenith), density: e.fog_density as f32, night: e.night as f32, wet: e.wet as f32 } }
}
impl From<&Sky> for Air {
    fn from(s: &Sky) -> Self { Self { sun: three(s.sun), sun_color: three(s.sun_color), ambient: three(s.ambient), fog: three(s.fog), zenith: three(s.zenith), density: s.fog_density as f32, night: s.night as f32, wet: 0.0 } }
}
/// How a picture is drawn, besides its size. `snap` moves every corner to a whole pixel, as the oldest
/// consoles did; `smooth` softens the picture where the window shows it at another size.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Look { pub dither: bool, pub windows: bool, pub snap: bool, pub smooth: bool }
/// The size of the picture for a place of `points` in the window. `rows` is a fixed height in pixels,
/// blown up to the window; 0 follows the window, `scale` pixels to a point: up to 2 pixels for each of the
/// screen's own, which the window then scales down smoothly.
pub fn picture_size(points: (f32, f32), rows: u32, scale: f32) -> (u32, u32) {
    let s = if rows > 0 { rows as f32 / points.1.max(1.0) } else { scale };
    let s = s.min(MOST as f32 / points.0.max(points.1).max(1.0));
    ((points.0 * s).round().max(16.0) as u32, (points.1 * s).round().max(16.0) as u32)
}

struct Picture { size: (u32, u32), color: wgpu::TextureView, depth: wgpu::TextureView }
pub(crate) struct List { pub buffer: wgpu::Buffer, pub count: u32, room: usize }
type Lists = [Option<List>; 4];
/// A block of the city in buffers of its own.
struct Chunk { id: (i64, i64), full: bool, bounds: Bounds, lists: Lists }
/// What one view draws: scenery that stays, solids that change with every picture, and the city's blocks.
#[derive(Default)]
pub struct Set { fixed: Lists, live: Lists, chunks: Vec<Chunk>, picture: Option<Picture>, texture: Option<(TextureId, bool)>, pub models: crate::gpu_models::Models, pub stats: Stats }
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Stats { pub size: (u32, u32), pub instances: u32, pub draws: u32, pub blocks: usize, pub blocks_in_view: usize }
impl Set {
    /// Replaces the scenery that stays.
    pub fn fix<T: Pod>(&mut self, device: &wgpu::Device, lists: &[Vec<T>; 4]) { self.fixed = [0, 1, 2, 3].map(|i| still(device, bytemuck::cast_slice(&lists[i]))); }
    /// Replaces the solids that move.
    pub fn live<T: Pod>(&mut self, state: &RenderState, lists: &[Vec<T>; 4]) {
        for (slot, list) in self.live.iter_mut().zip(lists) { keep(state, slot, bytemuck::cast_slice(list)); }
    }
    /// Loads a block, or the other version of one that is loaded: `full` is the one for near by.
    pub fn block(&mut self, device: &wgpu::Device, id: (i64, i64), full: bool, bounds: Bounds, lists: &[Vec<f32>; 4]) {
        self.chunks.retain(|c| c.id != id);
        self.chunks.push(Chunk { id, full, bounds, lists: [0, 1, 2, 3].map(|i| still(device, bytemuck::cast_slice(&lists[i]))) });
    }
    /// Which version of a block is loaded.
    pub fn has(&self, id: (i64, i64)) -> Option<bool> { self.chunks.iter().find(|c| c.id == id).map(|c| c.full) }
    pub fn drop_blocks(&mut self, keep: impl Fn((i64, i64)) -> bool) { self.chunks.retain(|c| keep(c.id)); }
}
const BYTES: usize = STRIDE * 4;
fn instances(bytes: &[u8]) -> u32 { (bytes.len() / BYTES) as u32 }
/// Writes a list that changes with every picture. A buffer with room enough is written over, not made again.
pub(crate) fn keep(state: &RenderState, slot: &mut Option<List>, bytes: &[u8]) {
    match slot {
        Some(l) if l.room >= bytes.len() => { if !bytes.is_empty() { state.queue.write_buffer(&l.buffer, 0, bytes); } l.count = instances(bytes); }
        _ if bytes.is_empty() => {}
        _ => {
            let room = bytes.len() + bytes.len() / 2 / BYTES * BYTES; // half as much again, so a crowd that grows is not a new buffer each time
            let buffer = state.device.create_buffer(&wgpu::BufferDescriptor { label: Some("live"), size: room as u64, usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
            state.queue.write_buffer(&buffer, 0, bytes);
            *slot = Some(List { buffer, count: instances(bytes), room });
        }
    }
}
pub(crate) fn still(device: &wgpu::Device, bytes: &[u8]) -> Option<List> {
    (!bytes.is_empty()).then(|| List { buffer: device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some("scenery"), contents: bytes, usage: wgpu::BufferUsages::VERTEX }), count: instances(bytes), room: bytes.len() })
}
pub struct Gpu { main: wgpu::RenderPipeline, sky: wgpu::RenderPipeline, frame: wgpu::Buffer, bind: wgpu::BindGroup, shapes: [(wgpu::Buffer, u32); 4], models: wgpu::RenderPipeline }

fn attr(shader_location: u32, floats: u32, offset: u64) -> wgpu::VertexAttribute {
    wgpu::VertexAttribute { format: if floats == 3 { wgpu::VertexFormat::Float32x3 } else { wgpu::VertexFormat::Float32x4 }, offset: offset * 4, shader_location }
}
impl Gpu {
    pub fn new(device: &wgpu::Device) -> Self {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("solids"), source: wgpu::ShaderSource::Wgsl(include_str!("solids.wgsl").into()) });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: None, entries: &[wgpu::BindGroupLayoutEntry {
            binding: 0, visibility: wgpu::ShaderStages::VERTEX_FRAGMENT, count: None, ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None } }] });
        let frame = device.create_buffer(&wgpu::BufferDescriptor { label: None, size: size_of::<Frame>() as u64, usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
        let bind = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &layout, entries: &[wgpu::BindGroupEntry { binding: 0, resource: frame.as_entire_binding() }] });
        let pipes = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], immediate_size: 0 });
        let instance = [attr(1, 3, 0), attr(2, 3, 3), attr(3, 4, 6), attr(4, 4, 10)];
        let corner = [attr(0, 3, 0)];
        let layouts = [
            Some(wgpu::VertexBufferLayout { array_stride: 12, step_mode: wgpu::VertexStepMode::Vertex, attributes: &corner }),
            Some(wgpu::VertexBufferLayout { array_stride: BYTES as u64, step_mode: wgpu::VertexStepMode::Instance, attributes: &instance }),
        ];
        let pipeline = |vs: &str, fs: &str, solid: bool| device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(vs), layout: Some(&pipes),
            vertex: wgpu::VertexState { module: &shader, entry_point: Some(vs), compilation_options: Default::default(), buffers: if solid { &layouts } else { &[] } },
            // Every solid is closed and wound outwards, so faces turned away are never drawn.
            primitive: wgpu::PrimitiveState { cull_mode: solid.then_some(wgpu::Face::Back), ..Default::default() },
            depth_stencil: Some(wgpu::DepthStencilState { format: DEPTH, depth_write_enabled: Some(solid), depth_compare: Some(if solid { wgpu::CompareFunction::LessEqual } else { wgpu::CompareFunction::Always }), stencil: Default::default(), bias: Default::default() }),
            multisample: Default::default(),
            fragment: Some(wgpu::FragmentState { module: &shader, entry_point: Some(fs), compilation_options: Default::default(), targets: &[Some(FORMAT.into())] }),
            multiview_mask: None, cache: None,
        });
        let shapes = [Mesh::Box, Mesh::Wedge, Mesh::Cyl, Mesh::Cone].map(|m| { let v = unit(m); (device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(&v), usage: wgpu::BufferUsages::VERTEX }), v.len() as u32) });
        Self { main: pipeline("vs", "fs", true), sky: pipeline("sky_vs", "sky_fs", false), frame, bind, shapes, models: crate::gpu_models::pipeline(device, &pipes) }
    }
    /// Draws one picture of a set and gives the image the window shows. `time` is in seconds.
    #[allow(clippy::too_many_arguments)]
    pub fn draw(&self, state: &RenderState, set: &mut Set, size: (u32, u32), eye: &Eye, air: &Air, look: Look, time: f32) -> TextureId {
        let device = &state.device;
        let fresh = set.picture.as_ref().is_none_or(|p| p.size != size);
        if fresh {
            let make = |format, usage| device.create_texture(&wgpu::TextureDescriptor { label: None, size: wgpu::Extent3d { width: size.0, height: size.1, depth_or_array_layers: 1 }, mip_level_count: 1, sample_count: 1, dimension: wgpu::TextureDimension::D2, format, usage: wgpu::TextureUsages::RENDER_ATTACHMENT | usage, view_formats: &[] });
            let view = |t: wgpu::Texture| t.create_view(&Default::default());
            set.picture = Some(Picture { size, color: view(make(FORMAT, wgpu::TextureUsages::TEXTURE_BINDING)), depth: view(make(DEPTH, wgpu::TextureUsages::empty())) });
        }
        let p = set.picture.as_ref().expect("the picture was just made");
        let four = |v: [f32; 3], w| [v[0], v[1], v[2], w];
        let flag = |on: bool| f32::from(u8::from(on));
        let snap = if look.snap { (size.0 as f32 / 2.0, size.1 as f32 / 2.0) } else { (0.0, 0.0) };
        state.queue.write_buffer(&self.frame, 0, bytemuck::bytes_of(&Frame { view_proj: eye.view_proj, cam: four(eye.fog_from, time), sun: four(air.sun, air.night), sun_color: four(air.sun_color, air.density * eye.fog_scale),
            ambient: four(air.ambient, flag(look.dither)), fog: four(air.fog, air.wet), zenith: four(air.zenith, eye.pitch * 0.6), look: [flag(look.windows), snap.0, snap.1, 0.0] }));
        // Blocks out of the camera's view are not drawn.
        let view = eye.flat();
        let seen: Vec<&Chunk> = set.chunks.iter().filter(|c| !out_of_view(&view, &c.bounds)).collect();
        let mut stats = Stats { size, instances: 0, draws: 0, blocks: set.chunks.len(), blocks_in_view: seen.len() };
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor { label: None,
                color_attachments: &[Some(wgpu::RenderPassColorAttachment { view: &p.color, depth_slice: None, resolve_target: None, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store } })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment { view: &p.depth, depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Discard }), stencil_ops: None }),
                timestamp_writes: None, occlusion_query_set: None, multiview_mask: None });
            pass.set_bind_group(0, &self.bind, &[]);
            pass.set_pipeline(&self.sky);
            pass.draw(0..3, 0..1);
            pass.set_pipeline(&self.main);
            for (i, (shape, verts)) in self.shapes.iter().enumerate() {
                pass.set_vertex_buffer(0, shape.slice(..));
                let lists = seen.iter().map(|c| &c.lists[i]).chain([&set.fixed[i], &set.live[i]]);
                for l in lists.flatten().filter(|l| l.count > 0) {
                    pass.set_vertex_buffer(1, l.buffer.slice(..));
                    pass.draw(0..*verts, 0..l.count);
                    stats.instances += l.count; stats.draws += 1;
                }
            }
            set.models.draw(&mut pass, &self.models, &mut stats);
        }
        state.queue.submit([encoder.finish()]);
        set.stats = stats;
        let filter = if look.smooth { wgpu::FilterMode::Linear } else { wgpu::FilterMode::Nearest };
        match set.texture {
            Some((id, smooth)) => { if fresh || smooth != look.smooth { state.renderer.write().update_egui_texture_from_wgpu_texture(device, &p.color, filter, id); set.texture = Some((id, look.smooth)); } id }
            None => { let id = state.renderer.write().register_native_texture(device, &p.color, filter); set.texture = Some((id, look.smooth)); id }
        }
    }
}
impl Set { /** The last picture, for a moment that needs no new one. */ pub fn last(&self) -> Option<TextureId> { self.texture.map(|t| t.0) } }
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_picture_follows_the_window_or_keeps_its_rows() {
        assert_eq!(picture_size((800.0, 600.0), 0, 2.0), (1600, 1200));
        assert_eq!(picture_size((800.0, 600.0), 240, 2.0), (320, 240));
        assert_eq!(picture_size((0.0, 0.0), 448, 1.0), (16, 16), "a window with no room yet still has a picture");
        let (w, h) = picture_size((6000.0, 3000.0), 0, 2.0);
        assert!(w <= MOST && h <= MOST && w == 2 * h, "{w} x {h}");
    }
    #[test]
    fn the_air_comes_from_the_hour() {
        let at = |h| Air::from(&liminal_city::scene::env_at(h));
        assert!(at(23.0).night > 0.95 && at(12.0).night < 0.05);
        assert!(at(12.0).fog[1] > at(23.0).fog[1] * 4.0);
        assert_eq!(at(12.0).wet, 0.0);
    }
}
