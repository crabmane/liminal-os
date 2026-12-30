//! The 3D renderer: src/ui/city/gl.mjs on wgpu. Instanced low-poly solids, flat shading, fog, lit
//! windows and a small off-screen picture that is blown up to the window. It draws into a texture of
//! its own, which the window shows as an image, so the same picture can be read back in a test.
use crate::view3d::{Eye, Mat};
use bytemuck::{Pod, Zeroable};
use eframe::wgpu::{self, util::DeviceExt};
use liminal_station::solid::{unit, Mesh, Solids, STRIDE};

const FORMAT: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
#[derive(Clone, Copy, Pod, Zeroable)]
#[repr(C)]
struct Frame { view_proj: Mat, cam: [f32; 4], sun: [f32; 4], sun_color: [f32; 4], ambient: [f32; 4], fog: [f32; 4], zenith: [f32; 4] }
/// The light and the air. One fixed evening for now; the clock and weather of the original come with their port.
pub struct Air { pub sun: [f32; 3], pub sun_color: [f32; 3], pub ambient: [f32; 3], pub fog: [f32; 3], pub zenith: [f32; 3], pub density: f32, pub night: f32 }
pub const EVENING: Air = Air { sun: [0.42, 0.78, 0.46], sun_color: [0.62, 0.52, 0.5], ambient: [0.5, 0.48, 0.62], fog: [0.36, 0.29, 0.46], zenith: [0.1, 0.09, 0.24], density: 0.0085, night: 0.75 };

struct Picture { size: (u32, u32), color: wgpu::TextureView, depth: wgpu::TextureView }
pub struct Gpu { main: wgpu::RenderPipeline, sky: wgpu::RenderPipeline, frame: wgpu::Buffer, bind: wgpu::BindGroup, shapes: [(wgpu::Buffer, u32); 4], solids: [Option<(wgpu::Buffer, u32)>; 4], picture: Option<Picture> }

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
            Some(wgpu::VertexBufferLayout { array_stride: STRIDE as u64 * 4, step_mode: wgpu::VertexStepMode::Instance, attributes: &instance }),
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
        Self { main: pipeline("vs", "fs", true), sky: pipeline("sky_vs", "sky_fs", false), frame, bind, shapes, solids: [const { None }; 4], picture: None }
    }
    pub fn upload(&mut self, device: &wgpu::Device, s: &Solids) {
        for (slot, list) in self.solids.iter_mut().zip(&s.mesh) {
            *slot = (!list.is_empty()).then(|| (device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(list), usage: wgpu::BufferUsages::VERTEX }), list.len() as u32));
        }
    }
    /// Draws one frame. True when the picture is a new one (its size changed).
    pub fn draw(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, size: (u32, u32), eye: &Eye, air: &Air, time: f32) -> bool {
        let fresh = self.picture.as_ref().is_none_or(|p| p.size != size);
        if fresh {
            let make = |format, usage| device.create_texture(&wgpu::TextureDescriptor { label: None, size: wgpu::Extent3d { width: size.0, height: size.1, depth_or_array_layers: 1 }, mip_level_count: 1, sample_count: 1, dimension: wgpu::TextureDimension::D2, format, usage: wgpu::TextureUsages::RENDER_ATTACHMENT | usage, view_formats: &[] });
            let texture = make(FORMAT, wgpu::TextureUsages::TEXTURE_BINDING);
            self.picture = Some(Picture { size, color: texture.create_view(&Default::default()), depth: make(DEPTH, wgpu::TextureUsages::empty()).create_view(&Default::default()) });
        }
        let Some(p) = &self.picture else { return false };
        let four = |v: [f32; 3], w| [v[0], v[1], v[2], w];
        queue.write_buffer(&self.frame, 0, bytemuck::bytes_of(&Frame { view_proj: eye.view_proj, cam: four(eye.fog_from, time), sun: four(air.sun, air.night), sun_color: four(air.sun_color, air.density * eye.fog_scale), ambient: four(air.ambient, 1.0), fog: four(air.fog, 0.0), zenith: four(air.zenith, eye.pitch * 0.6) }));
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
            for ((shape, verts), solids) in self.shapes.iter().zip(&self.solids) {
                let Some((list, count)) = solids else { continue };
                pass.set_vertex_buffer(0, shape.slice(..));
                pass.set_vertex_buffer(1, list.slice(..));
                pass.draw(0..*verts, 0..*count);
            }
        }
        queue.submit([encoder.finish()]);
        fresh
    }
    pub fn view(&self) -> Option<&wgpu::TextureView> { self.picture.as_ref().map(|p| &p.color) }
}
