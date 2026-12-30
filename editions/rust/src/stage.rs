//! The middle of the window: the station as a pixel picture, as solids, or walked through.
use crate::app::{ink, App, View, PAPER, QUIET};
use crate::gpu::{picture_size, Gpu, Look, EVENING};
use crate::view3d::{overseer, Eye};
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Rect, Sense};
use liminal_station::art;
use liminal_station::geo::{self, VIEW};
use liminal_station::solid;

impl App {
    pub(crate) fn flat(&mut self, ui: &mut egui::Ui) {
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        // The drawing is fitted as fitMap does: a larger window shows more of the station.
        let s = f64::from((rect.width() / VIEW.0 as f32).min(rect.height() / VIEW.1 as f32)).clamp(0.5, 1.5);
        self.camera.pad = (((f64::from(rect.width()) / s - VIEW.0) / 2.0).max(0.0), ((f64::from(rect.height()) / s - VIEW.1) / 2.0).max(0.0));
        if r.dragged() { let d = r.drag_delta(); self.camera.pan(f64::from(d.x) / s, f64::from(d.y) / s); }
        if r.hovered() { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { self.camera.zoom = geo::clamp_zoom(self.camera.zoom * f64::from(w / 400.0).exp()); } }
        let z = geo::clamp_zoom(self.camera.zoom);
        let frame = self.camera.frame();
        if r.clicked() { if let Some(p) = r.interact_pointer_pos() { let (x, y) = (f64::from(p.x - rect.left()) / s - self.camera.pad.0, f64::from(p.y - rect.top()) / s - self.camera.pad.1); let at = self.camera.tile_at(x, y); self.select(at); } }
        if self.flat.as_ref().is_none_or(|(_, _, c, n, ..)| *c != self.camera || *n != self.revision) {
            let (canvas, labels) = art::paint(&self.scene, &self.camera, &[], self.picked.as_deref());
            let image = egui::ColorImage::from_rgba_unmultiplied([canvas.w, canvas.h], &canvas.data);
            let handle = match self.flat.take() { Some((mut h, ..)) => { h.set(image, egui::TextureOptions::NEAREST); h } None => ui.ctx().load_texture("flat", image, egui::TextureOptions::NEAREST) };
            self.flat = Some((handle, labels, self.camera, self.revision, canvas.origin, [canvas.w, canvas.h]));
        }
        let Some((handle, labels, _, _, origin, size)) = &self.flat else { return };
        let k = (z * s) as f32;
        let to = |p: (f64, f64)| pos2(rect.left() + (p.0 - frame.left) as f32 * k, rect.top() + (p.1 - frame.top) as f32 * k);
        let paint = ui.painter().with_clip_rect(rect);
        paint.image(handle.id(), Rect::from_min_size(to(*origin), vec2(size[0] as f32 * 2.0 * k, size[1] as f32 * 2.0 * k)), Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
        let mut go = None;
        for l in labels {
            let (at, font) = (to(l.at), FontId::monospace((l.size as f32 * k).max(6.0)));
            if let Some((w, edge)) = l.plate {
                let plate = Rect::from_center_size(at - vec2(0.0, 2.5 * k), vec2(w as f32 * k, 23.0 * k));
                paint.rect(plate, 3.0, ink(0x211937), egui::Stroke::new(1.0, ink(edge)), egui::StrokeKind::Inside);
                paint.text(plate.center(), Align2::CENTER_CENTER, &l.text, font, ink(l.ink));
                if r.clicked() && r.interact_pointer_pos().is_some_and(|p| plate.contains(p)) { go = l.room; }
            } else { outlined(&paint, at, &l.text, font, ink(l.ink)); }
        }
        self.weather(ui, rect);
        if let Some(id) = go { self.go(id); }
    }
    /// The weather of the place that was chosen, over a flat map.
    pub(crate) fn weather(&self, ui: &egui::Ui, rect: Rect) {
        let Some(a) = self.desk.as_ref().and_then(|d| d.sky.now) else { return };
        let still = crate::panels::calm(ui.ctx());
        if a.fall != "dry" && !still { ui.ctx().request_repaint_after(std::time::Duration::from_millis(33)); }
        crate::sky::draw(ui.painter(), rect, &a, if still { 0.0 } else { ui.input(|i| i.time) });
    }
    pub(crate) fn solid(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        let Some(state) = frame.wgpu_render_state().cloned() else { ui.painter().text(rect.center(), Align2::CENTER_CENTER, "This computer has no graphics driver the 3D view can use. The 2D mall still works.", FontId::proportional(15.0), ink(PAPER)); return };
        let aspect = rect.width() / rect.height().max(1.0);
        let walking = self.view == View::Walk;
        if r.dragged() {
            let d = r.drag_delta();
            if walking { self.walker.yaw -= d.x * 0.005; self.walker.pitch = (self.walker.pitch - d.y * 0.005).clamp(-1.3, 1.3); }
            else if ui.input(|i| i.pointer.secondary_down()) { self.turn -= d.x * 0.006; }
            else { // the ground follows the pointer
                let k = 2.0 * self.half / rect.height() / solid::TILE;
                let (s, c) = self.turn.sin_cos();
                let (across, deep) = (d.x * k, d.y * k / 0.52f32.sin());
                self.camera.focus = geo::clamp_focus((self.camera.focus.0 - f64::from(c * across + s * deep), self.camera.focus.1 - f64::from(c * deep - s * across)));
            }
        }
        if r.hovered() && !walking { let w = ui.input(|i| i.smooth_scroll_delta().y); if w != 0.0 { self.half = (self.half * (-w / 400.0).exp()).clamp(5.0, 48.0); } }
        let (eye, focus, reach): (Eye, _, i32) = if walking { let t = self.walker.tile(); (self.walker.eye(aspect), (f64::from(t.0), f64::from(t.1)), 40) } else { (overseer(self.camera.focus, self.turn, 0.52, self.half, aspect), self.camera.focus, (self.half * aspect.max(1.0) * 1.5) as i32 + 8) };
        // Rebuilt when the scene changes and when the focus crosses into another block of tiles.
        let key = (self.revision, (focus.0 / 7.0).floor() as i32 * 1000 + reach / 6, (focus.1 / 7.0).floor() as i32);
        let gpu = self.gpu.get_or_insert_with(|| Gpu::new(&state.device));
        if self.built != Some(key) { let s = solid::build(&self.scene, focus, reach + 7); self.set.fix(&state.device, &s.mesh); self.names = s.names; self.built = Some(key); }
        let size = picture_size((rect.width(), rect.height()), 0, ui.ctx().pixels_per_point().min(1.0));
        let image = gpu.draw(&state, &mut self.set, size, &eye, &EVENING, Look { dither: true, windows: true, snap: false, smooth: false }, ui.input(|i| i.time) as f32);
        let paint = ui.painter().with_clip_rect(rect);
        paint.image(image, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
        let far = |p: &[f32; 3]| ((p[0] - eye.at[0]).powi(2) + (p[2] - eye.at[2]).powi(2)).sqrt();
        for (p, t, c) in &self.names {
            if walking && far(p) > 26.0 { continue; }
            if let Some((x, y)) = eye.project(*p).filter(|q| q.0.abs() < 1.0 && q.1.abs() < 1.0) { outlined(&paint, pos2(rect.center().x + x * rect.width() / 2.0, rect.center().y - y * rect.height() / 2.0), t, FontId::monospace(10.0), ink(*c)); }
        }
        if r.clicked() { if let Some(at) = r.interact_pointer_pos().and_then(|p| eye.tile_at((p.x - rect.center().x) / rect.width() * 2.0, (rect.center().y - p.y) / rect.height() * 2.0)) { self.select(at); } }
        if walking { paint.text(rect.left_bottom() + vec2(10.0, -10.0), Align2::LEFT_BOTTOM, "W A S D walk · drag looks around · Space hurries", FontId::proportional(12.0), ink(QUIET)); }
        // The way to the archive, the concourse, the court and the roofs.
        if walking && ui.put(Rect::from_min_size(rect.right_top() + vec2(-196.0, 10.0), vec2(186.0, 28.0)), egui::Button::new("Door to the 3D rooms")).clicked() { self.view = View::Rooms; }
    }
}
pub(crate) fn outlined(p: &egui::Painter, at: egui::Pos2, t: &str, font: FontId, c: Color32) {
    for d in [vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(0.0, -1.0), vec2(0.0, 1.0)] { p.text(at + d, Align2::CENTER_BOTTOM, t, font.clone(), ink(0x101a33)); }
    p.text(at, Align2::CENTER_BOTTOM, t, font, c);
}
