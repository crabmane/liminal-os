//! The owner's own 3D models in the city (`model` and `stand` of src/ui/city/gl.mjs): each has triangles
//! and a colour for every corner, and is drawn where the layout stands it. What is drawn here was read and
//! checked by `liminal_core::city_model` just before; nothing of the file itself reaches this place.
use crate::gpu::{Stats, DEPTH, FORMAT};
use eframe::wgpu::{self, util::DeviceExt};
use liminal_core::city_model::Mesh;
use liminal_station::solid::STRIDE;

struct Model { id: String, corners: wgpu::Buffer, count: u32, at: Option<(wgpu::Buffer, u32)> }
/// The models one view holds.
#[derive(Default)]
pub struct Models(Vec<Model>);
impl Models {
    pub fn add(&mut self, device: &wgpu::Device, id: &str, mesh: &Mesh) {
        let corners: Vec<f32> = mesh.positions.chunks_exact(3).zip(mesh.colors.chunks_exact(3)).flat_map(|(p, c)| p.iter().chain(c).copied()).collect();
        if corners.is_empty() { return; }
        let buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some("model"), contents: bytemuck::cast_slice(&corners), usage: wgpu::BufferUsages::VERTEX });
        self.0.retain(|m| m.id != id);
        self.0.push(Model { id: id.into(), corners: buffer, count: corners.len() as u32 / 6, at: None });
    }
    /// Where each stands: a list of instances for each id. A model that stands nowhere any more is let go.
    pub fn stand(&mut self, device: &wgpu::Device, at: &std::collections::BTreeMap<String, Vec<[f32; STRIDE]>>) {
        self.0.retain(|m| at.contains_key(&m.id));
        for m in &mut self.0 { let list = &at[&m.id]; m.at = (!list.is_empty()).then(|| (device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some("models stand"), contents: bytemuck::cast_slice(list), usage: wgpu::BufferUsages::VERTEX }), list.len() as u32)); }
    }
    pub fn draw(&self, pass: &mut wgpu::RenderPass<'_>, pipe: &wgpu::RenderPipeline, stats: &mut Stats) {
        for (m, (at, n)) in self.0.iter().filter_map(|m| Some((m, m.at.as_ref()?))) {
            pass.set_pipeline(pipe);
            pass.set_vertex_buffer(0, m.corners.slice(..));
            pass.set_vertex_buffer(1, at.slice(..));
            pass.draw(0..m.count, 0..*n);
            stats.instances += n; stats.draws += 1;
        }
    }
}
/// The light of solids.wgsl on corners that have colours of their own. Its vertex part is that file's, once more: an entry point cannot be called.
const SHADER: &str = concat!(include_str!("solids.wgsl"), "
@vertex fn model_vs(@location(0) corner: vec3f, @location(5) paint: vec3f, @location(1) pos: vec3f, @location(2) size: vec3f, @location(3) color: vec4f, @location(4) param: vec4f) -> Out {
  let c = cos(color.a); let s = sin(color.a);
  let p = corner * size;
  let w = vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + pos;
  var o: Out;
  o.clip = u.view_proj * vec4f(w, 1.0);
  if (u.look.y > 0.0 && o.clip.w > 0.0) { let g = floor(o.clip.xy / o.clip.w * u.look.yz + 0.5) / u.look.yz; o.clip.x = g.x * o.clip.w; o.clip.y = g.y * o.clip.w; }
  o.clip.z = (o.clip.z + o.clip.w) * 0.5;
  o.world = w; o.at = p; o.color = paint * color.rgb; o.param = param; o.size = size;
  return o;
}
");
/// A model may be open or wound either way, so both sides of its faces are drawn.
pub fn pipeline(device: &wgpu::Device, layout: &wgpu::PipelineLayout) -> wgpu::RenderPipeline {
    let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("models"), source: wgpu::ShaderSource::Wgsl(SHADER.into()) });
    let attr = |shader_location, format, offset: u64| wgpu::VertexAttribute { format, offset: offset * 4, shader_location };
    let (three, four) = (wgpu::VertexFormat::Float32x3, wgpu::VertexFormat::Float32x4);
    let (corner, stand) = ([attr(0, three, 0), attr(5, three, 3)], [attr(1, three, 0), attr(2, three, 3), attr(3, four, 6), attr(4, four, 10)]);
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("models"), layout: Some(layout),
        vertex: wgpu::VertexState { module: &shader, entry_point: Some("model_vs"), compilation_options: Default::default(), buffers: &[
            Some(wgpu::VertexBufferLayout { array_stride: 24, step_mode: wgpu::VertexStepMode::Vertex, attributes: &corner }),
            Some(wgpu::VertexBufferLayout { array_stride: STRIDE as u64 * 4, step_mode: wgpu::VertexStepMode::Instance, attributes: &stand }),
        ] },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: Some(wgpu::DepthStencilState { format: DEPTH, depth_write_enabled: Some(true), depth_compare: Some(wgpu::CompareFunction::LessEqual), stencil: Default::default(), bias: Default::default() }),
        multisample: Default::default(),
        fragment: Some(wgpu::FragmentState { module: &shader, entry_point: Some("fs"), compilation_options: Default::default(), targets: &[Some(FORMAT.into())] }),
        multiview_mask: None, cache: None,
    })
}
#[cfg(test)]
mod tests {
    #[test]
    fn the_shader_is_one_the_renderer_takes() {
        let m = wgpu::naga::front::wgsl::parse_str(super::SHADER).unwrap_or_else(|e| panic!("{}", e.emit_to_string(super::SHADER)));
        assert!(m.entry_points.iter().any(|e| e.name == "model_vs"));
    }
    use eframe::wgpu;
}
