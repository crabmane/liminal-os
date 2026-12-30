//! The colony map in the window, flat (src/ui/colony-map.mjs) and in 3D (src/ui/map3d/view.mjs), with
//! the card of the chosen district and the ride (src/ui/app.mjs). One map in two drawings: both show
//! the same districts, crew and lines, and a press on either chooses the same district.
use crate::app::{ink, App, View, PAPER, QUIET};
use crate::gpu::{picture_size, Air, Gpu, Look, Set};
use crate::view3d::Eye;
use eframe::egui::{self, pos2, vec2, Align2, Color32, FontId, Key, Pos2, Rect, RichText, Sense, TextureHandle};
use liminal_colony::data::{self, crew_title, crew_tone, district, district_of, neighbour, plan_ride, ride_card, routes_from, Member, Ride, Service, DISTRICTS, LAYERS};
use liminal_colony::paint::{self, view_colony, Flat, FlatHit, FlatView, Words};
use liminal_colony::scene::{build_live, build_map, sky_for, Effects, Layers, Live, OnTrack, Pawn, Person, Phase};
use liminal_colony::view::{more_crew, short_status, Hit, MapView, Now};
use liminal_core::reading::{text, Reading};
use liminal_station::art::Crew;

type Id = &'static str;
/// The light over the colony at an hour of the device's clock (src/ui/comfort.mjs).
pub fn phase_at(hour: i64) -> Phase { match hour { 6 => Phase::Dawn, 7..=17 => Phase::Day, 18..=19 => Phase::Dusk, _ => Phase::Night } }

// ---- a ride: the map's selection travels and a car is drawn on the line. Nothing is saved and no task waits for it.
const HOP_MS: f64 = 1500.0;
const DWELL_MS: f64 = 350.0;
const CALM_HOP_MS: f64 = 700.0;
#[derive(Clone, Debug)]
pub struct Riding { pub plan: Ride, hops: Vec<(Service, Id, Id)>, t0: f64, calm: bool }
impl Riding {
    pub fn board(from: Id, to: Id, now: f64, calm: bool) -> Option<Self> {
        let plan = plan_ride(from, to)?;
        let hops = plan.legs.iter().flat_map(|l| l.stops.windows(2).map(|s| (l.service, s[0], s[1])).collect::<Vec<_>>()).collect();
        Some(Self { plan, hops, t0: now, calm })
    }
    fn span(&self) -> f64 { if self.calm { CALM_HOP_MS } else { HOP_MS + DWELL_MS } }
    /// Where the car is at a time in milliseconds, or none once it has arrived. With less motion asked
    /// for, the car waits at each stop and then stands at the next one.
    pub fn at(&self, now: f64) -> Option<OnTrack> {
        let e = (now - self.t0).max(0.0);
        let i = (e / self.span()).floor();
        let (service, from, to) = *self.hops.get(i as usize)?;
        let p = if self.calm { 0.0 } else { ((e - i * self.span()) / HOP_MS).min(1.0) };
        Some(OnTrack { service, from: from.into(), to: to.into(), ahead: Some(to.into()), p: p * p * (3.0 - 2.0 * p) })
    }
    pub fn line(&self, now: f64) -> String {
        let i = ((now - self.t0).max(0.0) / self.span()) as usize;
        let Some((service, from, to)) = self.hops.get(i) else { return String::new() };
        let next = match self.hops.get(i + 1) { None => "That is your stop.".to_owned(), Some((s, ..)) if s != service => format!("Change there to the {}.", s.name()), Some((_, _, on)) => format!("After that: {}.", stop(on)) };
        format!("Riding the {} from {} to {}. {next}", service.name(), stop(from), stop(to))
    }
}
fn stop(id: &str) -> String { district(id).map_or(id.to_owned(), |d| format!("{} {}", d.n, d.name)) }

/// What each district's label says: only what the saved profile records, or what the place is for.
pub fn statuses(r: Option<&Reading>, crew: &[Member]) -> Vec<(String, String, bool)> {
    let n = |count: usize, word: &str| format!("{count} {word}{}", if count == 1 { "" } else { "s" });
    let home = crew.iter().filter(|m| district_of(m) == "residential").count();
    let busy = crew.iter().filter(|m| m.agent && m.status == "active").count();
    let agents = crew.iter().filter(|m| m.agent).count();
    let queued = r.map_or(0, |r| r.jobs.iter().filter(|j| text(j, "status") == "queued").count());
    let waiting = r.map_or(0, |r| r.approvals);
    let dream = format!("seed {}", r.map(|r| r.seed.as_str()).filter(|s| !s.is_empty()).unwrap_or("after-hours"));
    [
        ("nexus", if waiting > 0 { format!("{waiting} waiting for you") } else if agents > 0 { format!("{} · {busy} working", n(agents, "agent")) } else { "command desk".into() }, waiting > 0),
        ("mall", r.map_or("0 storefronts".into(), |r| n(r.projects.len(), "storefront")), false), ("engineering", "test bench".into(), false), ("archive", "colony memory".into(), false), ("observatory", "this device".into(), false), ("industrial", "workflows".into(), false),
        ("residential", format!("{} crew · {home} home", crew.len()), false), ("botanical", "simulation".into(), false), ("midnight", if queued > 0 { format!("{} queued", n(queued, "shift")) } else { "no shift queued".into() }, false),
        ("dreamscape", dream, false), ("backrooms", n(r.map_or(0, |r| r.buildings.len()), "building"), false), ("hypernet", "world gate".into(), false),
    ].map(|(id, words, alert)| (id.into(), words, alert)).into()
}
/// The crew and the agents of the scene as the map takes them.
/// An agent with nothing open is drawn where the off-duty routine has them at `hour`, a simulation.
pub fn members(crew: &[Crew], r: Option<&Reading>, hour: i64) -> Vec<Member> {
    crew.iter().map(|c| {
        let agent = c.id.strip_prefix("h:");
        let profession = agent.and_then(|id| r?.agents.iter().find(|a| text(a, "id") == id)).map_or(String::new(), |a| text(a, "profession").to_owned());
        let idle = agent.is_some() && c.status == "idle" && c.job.is_none();
        let off_duty = idle.then(|| crate::panels::off_duty_place(&c.label, &profession, hour as i8).to_owned());
        Member { id: c.id.clone(), label: c.label.clone(), role: c.role.clone(), status: c.status.clone(), agent: agent.is_some(), profession, color: c.color.clone(), off_duty }
    }).collect()
}
/// The flat map's picture and what it was painted for.
struct Painted { image: TextureHandle, words: Vec<Words>, view: FlatView, size: (usize, usize), what: u64, at: f64, took: f64 }
pub struct Colony {
    chosen: Id, layers: Layers, map: MapView, set: Set, built: Option<(Phase, Layers)>, pawns: Vec<Pawn>, labels: Vec<(Id, Rect)>, up: bool, slide: bool,
    x: f64, y: f64, zoom: f64, flat: Option<Painted>, picked: Option<String>, ride: Option<Riding>, to: Id, still: bool, /** Held still by the comfort choice, not by a press here. */ held: bool, plan: bool,
    crew: Vec<Member>, status: Vec<(String, String, bool)>, read: Option<(usize, i64)>, stamp: u64,
}
impl Default for Colony {
    fn default() -> Self {
        Self { chosen: "nexus", layers: Layers::default(), map: MapView::new(), set: Set::default(), built: None, pawns: vec![], labels: vec![], up: false, slide: false,
            x: 0.0, y: 0.0, zoom: 1.0, flat: None, picked: None, ride: None, to: "mall", still: false, held: false, plan: false, crew: vec![], status: vec![], read: None, stamp: 0 }
    }
}
impl Colony {
    /// Chooses a district. `here` is a press on the picture itself: the camera then stays where it is.
    fn choose(&mut self, id: Id, here: bool) {
        self.chosen = id; self.picked = None; self.stamp += 1;
        if self.to == id { self.to = DISTRICTS.iter().find(|d| d.id != id).map_or("mall", |d| d.id); }
        if here { self.map.press(id); }
        self.map.set(Some(id));
    }
    /// The chosen district, and whether a ride runs.
    pub(crate) fn place(&self) -> (&'static str, bool) { (self.chosen, self.ride.is_some()) }
    /// Shows a district, with one of the crew picked out in it.
    pub(crate) fn visit(&mut self, id: Id, who: Option<String>) { self.choose(id, false); self.picked = who; }
    /// Shows the boarding card from one district to another; nothing is boarded.
    pub(crate) fn trip(&mut self, from: Id, to: Id) { self.choose(from, false); self.to = to; }
    fn track(&self, now: f64) -> Option<OnTrack> { self.ride.as_ref().filter(|_| self.layers.transit)?.at(now) }
    /// The flat map nearer or farther; what lies at a point of the picture stays there.
    fn closer(&mut self, by: f64, at: [f64; 2], area: [f64; 4]) {
        let was = view_colony(self.x, self.y, self.zoom, Some(area));
        let now = view_colony(self.x, self.y, (was.zoom * by).clamp(data::COLONY_ZOOM.0, data::COLONY_ZOOM.1), Some(area));
        let k = now.k / was.k;
        let new = view_colony(at[0] - was.mid[0] - k * (at[0] - was.mid[0] - was.x), at[1] - was.mid[1] - k * (at[1] - was.mid[1] - was.y), now.zoom, Some(area));
        (self.x, self.y, self.zoom) = (new.x, new.y, new.zoom);
    }
}
fn tone(c: Color32, k: f32) -> Color32 { c.gamma_multiply(k) }
/// A line of words with a dark edge, so it reads over any scenery.
pub(crate) fn edged(p: &egui::Painter, at: Pos2, anchor: Align2, t: &str, font: FontId, c: Color32) {
    for d in [vec2(-1.0, 0.0), vec2(1.0, 0.0), vec2(0.0, -1.0), vec2(0.0, 1.0)] { p.text(at + d, anchor, t, font.clone(), ink(0x0a0c18)); }
    p.text(at, anchor, t, font, c);
}
/// What a press or a key of the map asks of the app.
enum Ask { Choose(Id, bool), Crew(String), Enter(Id), Tool(&'static str), Room(&'static str), Ride, Stop }
impl App {
    /// The colony map: flat, or in 3D.
    pub(crate) fn colony(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame) {
        let mut c = self.colony.take().unwrap_or_default();
        let hour = crate::city::now().hour;
        if c.read != Some((self.revision, hour)) {
            c.crew = members(&self.scene.crew, self.reading.as_ref(), hour);
            c.status = statuses(self.reading.as_ref(), &c.crew);
            c.read = Some((self.revision, hour)); c.stamp += 1; c.map.set(Some(c.chosen));
        }
        let ms = ui.input(|i| i.time) * 1000.0;
        let less = crate::panels::hold(ui.ctx(), &mut c.still, &mut c.held);
        let mut asks = vec![];
        if let Some(r) = &c.ride {
            if r.at(ms).is_none() { let to = r.plan.to; c.ride = None; c.choose(to, false); self.say = format!("Arrived at {}.", stop(to)); }
            ui.ctx().request_repaint();
        }
        let solid = self.view == View::ColonySolid;
        ui.horizontal_wrapped(|ui| {
            for l in &LAYERS {
                let on = match l.id { "concourse" => &mut c.layers.concourse, "transit" => &mut c.layers.transit, "service" => &mut c.layers.service, _ => &mut c.layers.hidden };
                if ui.toggle_value(on, l.name).on_hover_text(l.note).changed() { c.stamp += 1; }
            }
            ui.separator();
            ui.add_enabled(!less, egui::Checkbox::new(&mut c.still, "Hold still")).on_hover_text("Nothing moves by itself: lights, clouds and the cube stand still.");
            if solid {
                if ui.button("⟲").on_hover_text("Turn left (Q)").clicked() { c.map.turn(-0.35); }
                if ui.button("⟳").on_hover_text("Turn right (R)").clicked() { c.map.turn(0.35); }
            }
            let mut by = 1.0;
            if ui.button("+").on_hover_text("Closer (+)").clicked() { by = 1.25; }
            if ui.button("−").on_hover_text("Farther (-)").clicked() { by = 0.8; }
            if by != 1.0 { if solid { c.map.zoom(by, None); } else { c.zoom = (c.zoom * by).clamp(data::COLONY_ZOOM.0, data::COLONY_ZOOM.1); } }
            if ui.button("Whole colony").on_hover_text("Home").clicked() { c.map.reset(); (c.x, c.y, c.zoom) = (0.0, 0.0, 1.0); }
        });
        let (rect, r) = ui.allocate_exact_size(ui.available_size(), Sense::click_and_drag());
        self.colony_keys(ui, &mut c, solid, &mut asks);
        if solid { self.colony_solid(ui, frame, &mut c, rect, &r, ms, &mut asks); } else { colony_flat(ui, &mut c, rect, &r, ms, &mut asks); self.weather(ui, rect); }
        let hint = if solid { "Drag turns · right button or Shift and drag moves · wheel zooms · arrow keys choose · E enters" } else { "Drag moves · wheel zooms · arrow keys choose · E enters · V shows it in 3D" };
        ui.painter().text(rect.left_bottom() + vec2(10.0, -8.0), Align2::LEFT_BOTTOM, hint, FontId::proportional(12.0), ink(QUIET));
        self.colony_asked(ui, &mut c, asks, ms);
        self.colony = Some(c);
    }
    /// The desk beside the map: the chosen district's card.
    pub(crate) fn colony_desk(&mut self, ui: &mut egui::Ui) {
        let mut c = self.colony.take().unwrap_or_default();
        let (ms, mut asks) = (ui.input(|i| i.time) * 1000.0, vec![]);
        district_card(ui, &mut c, ms, &mut asks);
        self.colony_asked(ui, &mut c, asks, ms);
        self.colony = Some(c);
    }
    fn colony_asked(&mut self, ui: &egui::Ui, c: &mut Colony, asks: Vec<Ask>, ms: f64) {
        for ask in asks {
            match ask {
                Ask::Choose(id, here) => c.choose(id, here),
                Ask::Crew(id) => { if let Some(m) = c.crew.iter().find(|m| m.id == id) { self.say = format!("{}, in {}.", crew_title(m), stop(district_of(m))); } c.picked = Some(id.clone()); self.picked = Some(id); c.stamp += 1; c.map.refit(); }
                Ask::Enter(id) => { c.choose(id, false); if let Some(d) = district(id) { match (d.enter.first(), d.tool) { (Some((_, room)), _) => { self.go(room); self.view = View::Flat; } (_, Some((_, tool))) => self.open_tool(tool), _ => self.say = format!("{} has no room on the local floor yet.", d.name) } } }
                Ask::Tool(id) => self.open_tool(id),
                Ask::Room(id) => { self.go(id); self.view = View::Flat; }
                Ask::Ride => if let Some(r) = Riding::board(c.chosen, c.to, ms, c.still) { self.say = format!("Boarded the {} at {} for {}. No task waits for this ride.", r.hops[0].0.name(), stop(r.plan.from), stop(r.plan.to)); c.layers.transit = true; c.ride = Some(r); }
                Ask::Stop => c.ride = None,
            }
            ui.ctx().request_repaint();
        }
    }
    fn colony_keys(&mut self, ui: &egui::Ui, c: &mut Colony, solid: bool, asks: &mut Vec<Ask>) {
        if ui.ctx().egui_wants_keyboard_input() { return; }
        let hit = |k: Key| ui.input(|i| i.key_pressed(k));
        for (key, dx, dy) in [(Key::ArrowUp, 0.0, -1.0), (Key::ArrowDown, 0.0, 1.0), (Key::ArrowLeft, -1.0, 0.0), (Key::ArrowRight, 1.0, 0.0)] {
            if hit(key) { let [x, y] = if solid { c.map.way(dx, dy) } else { [dx, dy] }; asks.push(Ask::Choose(neighbour(c.chosen, x, y), false)); }
        }
        if hit(Key::E) || hit(Key::Enter) { asks.push(Ask::Enter(c.chosen)); }
        if hit(Key::V) { self.view = if solid { View::Colony } else { View::ColonySolid }; ui.ctx().request_repaint(); }
        let by = if hit(Key::Plus) || hit(Key::Equals) { 1.25 } else if hit(Key::Minus) { 0.8 } else { 1.0 };
        if by != 1.0 { if solid { c.map.zoom(by, None); } else { c.zoom = (c.zoom * by).clamp(data::COLONY_ZOOM.0, data::COLONY_ZOOM.1); } }
        if hit(Key::Home) { c.map.reset(); (c.x, c.y, c.zoom) = (0.0, 0.0, 1.0); }
        if solid {
            if hit(Key::Q) { c.map.turn(-0.2); } if hit(Key::R) { c.map.turn(0.2); }
            if hit(Key::PageUp) { c.map.tilt(0.12); } if hit(Key::PageDown) { c.map.tilt(-0.12); }
        }
    }
    #[allow(clippy::too_many_arguments)]
    fn colony_solid(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame, c: &mut Colony, rect: Rect, r: &egui::Response, ms: f64, asks: &mut Vec<Ask>) {
        let Some(state) = frame.wgpu_render_state().cloned() else { no_card(ui, rect, "The flat map still works."); return };
        let (w, h) = (f64::from(rect.width()), f64::from(rect.height()));
        let here = |p: Pos2| (f64::from(p.x - rect.left()), f64::from(p.y - rect.top()));
        if !c.up { c.map.show(); c.map.set(Some(c.chosen)); c.up = true; }
        c.map.place(w, h, Some([4.0, w - 4.0, 34f64.min(h / 3.0), h - 20.0]));
        // The hand on the map. A name keeps its own click, and is a handle for the map once it is dragged.
        let label = |p: Pos2| c.labels.iter().find(|l| l.1.contains(p)).map(|l| l.0);
        let (pressed, released, at, shift, other, wheel) = ui.input(|i| (i.pointer.any_pressed(), i.pointer.any_released(), i.pointer.latest_pos(), i.modifiers.shift, i.pointer.secondary_down() || i.pointer.middle_down(), i.smooth_scroll_delta().y));
        let mut chosen = None;
        if let Some(p) = at {
            let ((x, y), over) = (here(p), label(p));
            if pressed && r.is_pointer_button_down_on() { c.slide = other || shift; c.map.grab(x, y, c.slide, over.is_some()); }
            if r.is_pointer_button_down_on() { c.map.drag(x, y); }
            if released { chosen = c.map.release(&c.pawns, x, y).map(|h| match h { Hit::Crew(id) => Ask::Crew(id), Hit::District(id) => Ask::Choose(id, true) }); }
            if r.clicked() { if let Some(id) = over { chosen = Some(Ask::Choose(id, true)); } }
            if r.double_clicked() { if let Some(id) = over.or_else(|| match c.map.under(&c.pawns, x, y) { Some(Hit::District(id)) => Some(id), _ => None }) { asks.push(Ask::Enter(id)); } }
            if r.hovered() {
                if wheel != 0.0 { c.map.zoom((f64::from(wheel) / 300.0).exp(), Some([x, y])); }
                match c.map.under(&c.pawns, x, y) {
                    Some(Hit::Crew(id)) => { ui.ctx().set_cursor_icon(egui::CursorIcon::PointingHand); if let Some(m) = c.crew.iter().find(|m| m.id == id) { r.clone().on_hover_text_at_pointer(crew_title(m)); } }
                    Some(_) => ui.ctx().set_cursor_icon(egui::CursorIcon::PointingHand), None => ui.ctx().set_cursor_icon(egui::CursorIcon::Grab),
                }
            }
        } else if released { c.map.let_go(); }
        asks.extend(chosen);
        let (phase, car) = (crate::panels::light(ui.ctx(), crate::city::now().hour), c.track(ms));
        let key = Some((phase, c.layers));
        if let Some(pic) = c.map.tick(ms.max(1.0), Now { wanted: true, still: c.still, riding: c.ride.is_some(), changed: c.built != key }) {
            let gpu = self.gpu.get_or_insert_with(|| Gpu::new(&state.device));
            if c.built != key { c.set.fix(&state.device, &build_map(phase, Effects::Full, c.layers).mesh); c.built = key; }
            let (solids, pawns) = build_live(&Live {
                crew: c.crew.iter().map(|m| Person { id: m.id.clone(), district: district_of(m).into(), color: Some(format!("#{:06x}", crew_tone(m))), status: m.status.clone() }).collect(),
                picked: c.picked.clone(), selected: Some(c.chosen.into()), alerts: c.status.iter().filter(|s| s.2).map(|s| s.0.clone()).collect(), ride: car, case_mark: None, time: pic.seconds, still: pic.calm });
            c.pawns = pawns;
            c.set.live(&state, &solids.mesh);
            let eye = pic.shot.eye.map(|v| v as f32);
            let eye = Eye::from_matrix(pic.shot.view_proj, eye, eye, 1.0, pic.shot.pitch as f32);
            gpu.draw(&state, &mut c.set, picture_size((rect.width(), rect.height()), 0, pic.sharp.min(2.0) as f32), &eye, &Air::from(&sky_for(phase)), Look { dither: false, windows: true, snap: false, smooth: true }, pic.seconds as f32);
            ui.ctx().request_repaint();
        } else { ui.ctx().request_repaint_after(std::time::Duration::from_millis(if c.still { 500 } else { 12 })); }
        let p = ui.painter().with_clip_rect(rect);
        if let Some(id) = c.set.last() { p.image(id, rect, Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE); }
        let on_page = |at: [f64; 2]| rect.min + vec2(at[0] as f32, at[1] as f32);
        for s in c.map.signs(c.layers.hidden) {
            let gate = data::GATES.iter().find(|g| g.side == s.id);
            let words = gate.map_or_else(|| data::HIDDEN_DOORS.iter().find(|d| d.id == s.id).map_or(String::new(), |d| d.name.into()), |g| if c.map.near() { format!("{} gate · {}", g.side, g.name) } else { format!("{} gate", g.side) });
            edged(&p, on_page(s.at), Align2::CENTER_TOP, &words, FontId::proportional(10.5), ink(0xcfc6ee));
        }
        // The names, the farthest first, so the nearer ones lie over them.
        let mut looks: Vec<(Id, std::sync::Arc<egui::Galley>, std::sync::Arc<egui::Galley>)> = vec![];
        for d in &DISTRICTS {
            let short = c.status.iter().find(|s| s.0 == d.id).map_or(String::new(), |s| short_status(&s.1));
            let more = more_crew(c.crew.iter().filter(|m| district_of(m) == d.id).count()).map_or(String::new(), |m| format!("  {m}"));
            looks.push((d.id, p.layout_no_wrap(format!("{}{more}", d.short), FontId::proportional(12.0), Color32::PLACEHOLDER), p.layout_no_wrap(short, FontId::proportional(9.5), Color32::PLACEHOLDER)));
        }
        let size = |id: &str| looks.iter().find(|l| l.0 == id).map_or((120.0, 29.0), |l| (f64::from(l.1.size().x.max(l.2.size().x)) + 34.0, 30.0));
        let tags = c.map.tags(size);
        c.labels.clear();
        for t in tags.iter().rev() {
            let (Some(d), Some((_, name, line))) = (district(t.id), looks.iter().find(|l| l.0 == t.id)) else { continue };
            let (w, h) = size(t.id);
            let plate = Rect::from_center_size(on_page([t.at[0], t.at[1] + h / 2.0]), vec2(w as f32, h as f32));
            let (k, alert, current) = (if t.behind { 0.45 } else { 1.0 }, c.status.iter().any(|s| s.0 == t.id && s.2), c.chosen == t.id);
            p.rect(plate, 5.0, tone(Color32::from_rgba_unmultiplied(20, 16, 40, 225), k), egui::Stroke::new(if current { 2.0 } else { 1.0 }, tone(if alert { ink(0xffc04d) } else if current { ink(0xffffff) } else { ink(d.color) }, k)), egui::StrokeKind::Inside);
            let num = Rect::from_min_size(plate.min + vec2(4.0, 5.0), vec2(20.0, 20.0));
            p.rect_filled(num, 4.0, tone(ink(d.color), k));
            p.text(num.center(), Align2::CENTER_CENTER, d.n, FontId::proportional(11.0), tone(ink(0x14102a), k));
            p.galley(plate.min + vec2(28.0, 2.0), name.clone(), tone(ink(PAPER), k));
            p.galley(plate.min + vec2(28.0, 16.0), line.clone(), tone(if alert { ink(0xffd69f) } else { ink(0xbdb4dd) }, k));
            c.labels.insert(0, (d.id, plate));
        }
    }
}
pub(crate) fn no_card(ui: &egui::Ui, rect: Rect, still: &str) { ui.painter().text(rect.center(), Align2::CENTER_CENTER, format!("This computer has no graphics driver the 3D view can use. {still}"), FontId::proportional(15.0), ink(PAPER)); }

fn colony_flat(ui: &mut egui::Ui, c: &mut Colony, rect: Rect, r: &egui::Response, ms: f64, asks: &mut Vec<Ask>) {
    c.up = false;
    let ppp = f64::from(ui.ctx().pixels_per_point());
    // The picture's own unit: 720 by 460 of them fit the window, and a larger window shows more sky.
    let s = f64::from((rect.width() / 720.0).min(rect.height() / 460.0)).max(0.2);
    let (w, h) = (f64::from(rect.width()) / s, f64::from(rect.height()) / s);
    let area = [4.0, w - 4.0, 12.0, h - 20.0];
    let unit = |p: Pos2| [f64::from(p.x - rect.left()) / s, f64::from(p.y - rect.top()) / s];
    if r.dragged() { let d = r.drag_delta(); c.x += f64::from(d.x) / s; c.y += f64::from(d.y) / s; }
    if r.hovered() { let (wheel, at) = ui.input(|i| (i.smooth_scroll_delta().y, i.pointer.latest_pos())); if let Some(p) = at.filter(|_| wheel != 0.0) { c.closer((f64::from(wheel) / 300.0).exp(), unit(p), area); } }
    let view = view_colony(c.x, c.y, c.zoom, Some(area));
    (c.x, c.y, c.zoom) = (view.x, view.y, view.zoom);
    let car = c.track(ms);
    let riding = car.is_some();
    let state = Flat { status: c.status.clone(), crew: c.crew.clone(), picked: c.picked.clone(), case_mark: None, ride: car, plain: false, k: view.k };
    let shapes = || -> Vec<paint::Shape> { paint::draw(&state).into_iter().filter(|s| paint::shown(s.layer, c.layers, None)).collect() };
    let size = ((rect.width() as f64 * ppp).round().max(16.0) as usize, (rect.height() as f64 * ppp).round().max(16.0) as usize);
    // Painting takes a moment, so while the map is moved the last picture is moved with it, and a new
    // one is painted as often as this computer keeps up with.
    let same = c.flat.as_ref().is_some_and(|f| f.view == view && f.size == size && f.what == c.stamp) && !riding;
    let due = c.flat.as_ref().is_none_or(|f| f.size != size || ms - f.at > f.took * 3.0);
    if !same && due {
        let from = std::time::Instant::now();
        let (canvas, words) = paint::raster(&shapes(), &view, size.0, size.1, s * ppp, Some(c.chosen));
        let image = egui::ColorImage::from_rgba_unmultiplied([canvas.w, canvas.h], &canvas.data);
        let image = match c.flat.take() { Some(mut f) => { f.image.set(image, egui::TextureOptions::LINEAR); f.image } None => ui.ctx().load_texture("colony", image, egui::TextureOptions::LINEAR) };
        c.flat = Some(Painted { image, words, view, size, what: c.stamp, at: ms, took: from.elapsed().as_secs_f64() * 1000.0 });
    }
    if !same { ui.ctx().request_repaint(); }
    let Some(f) = &c.flat else { return };
    // Where the painted picture's corner lies in the view of this moment.
    let (k, corner) = ((view.scale / f.view.scale) as f32, view.to_picture(f.view.to_map([0.0, 0.0])));
    let to = |p: [f64; 2]| rect.min + vec2(((corner[0] + p[0] / (s * ppp) * f64::from(k)) * s) as f32, ((corner[1] + p[1] / (s * ppp) * f64::from(k)) * s) as f32);
    let p = ui.painter().with_clip_rect(rect);
    p.rect_filled(rect, 0.0, ink(paint::SKY.1[1].1));
    p.image(f.image.id(), Rect::from_min_max(to([0.0, 0.0]), to([f.size.0 as f64, f.size.1 as f64])), Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0)), Color32::WHITE);
    for w in &f.words {
        let size = (w.size / ppp) as f32 * k;
        let anchor = match w.anchor { "middle" => Align2::CENTER_BOTTOM, "end" => Align2::RIGHT_BOTTOM, _ => Align2::LEFT_BOTTOM };
        // A word stands on its line; the font's own box reaches a little below it.
        p.text(to(w.at) + vec2(0.0, size * 0.25), anchor, &w.text, FontId::proportional(size.max(5.0)), ink(w.ink));
    }
    let at = ui.input(|i| i.pointer.latest_pos()).filter(|_| r.hovered());
    if let Some(p) = at {
        if r.clicked() || r.double_clicked() {
            match paint::hit(&shapes(), &view, unit(p)[0], unit(p)[1]) {
                Some(FlatHit::Crew(id)) => asks.push(Ask::Crew(id)),
                Some(FlatHit::District(id)) => asks.push(if r.double_clicked() { Ask::Enter(id) } else { Ask::Choose(id, true) }),
                None => {}
            }
        }
    }
}
/// The card of the chosen district: what it is for, what can be opened from it, its neighbours and the ride.
fn district_card(ui: &mut egui::Ui, c: &mut Colony, ms: f64, asks: &mut Vec<Ask>) {
    let Some(d) = district(c.chosen) else { return };
    ui.add_space(8.0);
    ui.label(RichText::new(format!("{}  {}", d.n, d.name)).color(crate::theme::shade(d.color)).size(17.0).strong());
    let small = |t: &str| RichText::new(t).small().color(crate::theme::shade(QUIET));
    ui.label(d.role);
    if let Some(s) = c.status.iter().find(|s| s.0 == d.id) { ui.colored_label(crate::theme::shade(if s.2 { 0xffd69f } else { 0xbaf4d1 }), &s.1); }
    ui.horizontal_wrapped(|ui| {
        for (name, id) in d.tool.iter().chain(d.more) { if ui.button(*name).clicked() { asks.push(Ask::Tool(id)); } }
        for (name, id) in d.enter { if ui.button(format!("Enter {name}")).clicked() { asks.push(Ask::Room(id)); } }
    });
    let here: Vec<&Member> = c.crew.iter().filter(|m| district_of(m) == d.id).collect();
    for m in here.iter().take(6) { if ui.selectable_label(c.picked.as_ref() == Some(&m.id), crew_title(m)).clicked() { asks.push(Ask::Crew(m.id.clone())); } if m.off_duty.is_some() { ui.label(small(&format!("Off duty (simulation): {}.", crate::panels::off_duty(&m.label, &m.profession, crate::city::now().hour as i8)))); } }
    if here.len() > 6 { ui.label(small(&format!("and {} more", here.len() - 6))); }
    ui.separator();
    let routes = routes_from(d.id);
    ui.label(small("On foot to"));
    ui.horizontal_wrapped(|ui| for id in &routes.walk { if ui.small_button(district(id).map_or(*id, |d| d.name)).clicked() { asks.push(Ask::Choose(id, false)); } });
    for (line, stops) in &routes.rail { ui.label(small(&format!("{}: {}", line.name(), stops.iter().map(|s| stop(s)).collect::<Vec<_>>().join(" and ")))); }
    if !routes.lift.is_empty() { ui.label(small(&format!("South lift: {}", routes.lift.iter().map(|s| stop(s)).collect::<Vec<_>>().join(", ")))); }
    if let Some(g) = routes.gate { ui.label(small(&format!("{} gate: {}", g.side, g.name))); if ui.small_button(format!("Enter {}", g.name)).clicked() { asks.push(Ask::Tool(g.panel)); } }
    ui.separator();
    if let Some(r) = &c.ride {
        ui.label(r.line(ms));
        ui.label(small("A ride is only drawn: nothing is saved and no task waits for it."));
        if ui.button("Get off").clicked() { asks.push(Ask::Stop); }
    } else {
        ui.horizontal(|ui| {
            ui.label("Ride to");
            egui::ComboBox::from_id_salt("ride").width(130.0).selected_text(district(c.to).map_or(c.to, |d| d.name)).show_ui(ui, |ui| for o in DISTRICTS.iter().filter(|o| o.id != d.id) { ui.selectable_value(&mut c.to, o.id, o.name); });
        });
        if let Some(plan) = plan_ride(d.id, c.to) {
            let card = ride_card(&plan);
            for l in &card.legs { ui.label(small(l)); }
            ui.label(small(&card.interchange)); ui.label(small(&card.total));
            if ui.button("Board").clicked() { asks.push(Ask::Ride); }
        }
    }
    ui.toggle_value(&mut c.plan, "The plan for this place");
    if c.plan { for (k, v) in [("Landmark", d.landmark), ("The plan", d.plan), ("First bay to fit out", d.bay)] { ui.label(small(k)); ui.label(v); } ui.label(small("From the world design. Only the buttons above work today; the rest of the plan is not built yet.")); }
    ui.label(small("Crew are drawn by recorded state: at home when nothing is open, otherwise in the district for their work. The drawing changes nothing."));
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_ride_follows_the_clock_and_ends() {
        let r = Riding::board("nexus", "backrooms", 1000.0, false).expect("a ride");
        let first = r.at(1000.0).expect("it has left");
        assert_eq!((first.from.as_str(), first.p), ("nexus", 0.0));
        assert!((r.at(1750.0).expect("half way").p - 0.5).abs() < 1e-9);
        assert_eq!(r.at(1000.0 + HOP_MS + 100.0).expect("at the stop").p, 1.0);
        let end = 1000.0 + r.plan.stops() as f64 * (HOP_MS + DWELL_MS);
        assert_eq!(r.at(end - 1.0).expect("the last hop").to, "backrooms");
        assert!(r.at(end).is_none());
        assert!(r.line(end - 1.0).ends_with("That is your stop."));
        assert_eq!(Riding::board("nexus", "backrooms", 0.0, true).expect("a ride").at(300.0).expect("it waits").p, 0.0);
        assert!(Riding::board("nexus", "nexus", 0.0, false).is_none());
    }
    #[test]
    fn a_press_on_the_flat_map_chooses_the_island_under_it() {
        let (ctx, mut c) = (egui::Context::default(), Colony::default());
        let screen = Rect::from_min_size(pos2(0.0, 0.0), vec2(720.0, 460.0));
        // Where the mall's ground lies in the picture.
        let view = view_colony(0.0, 0.0, 1.0, Some([4.0, 716.0, 12.0, 440.0]));
        let at = view.to_picture(district("mall").expect("the mall").at);
        let at = pos2(at[0] as f32, at[1] as f32);
        let mut asked = vec![];
        let button = |pressed| egui::Event::PointerButton { pos: at, button: egui::PointerButton::Primary, pressed, modifiers: Default::default() };
        for (i, events) in [vec![], vec![egui::Event::PointerMoved(at)], vec![button(true)], vec![button(false)], vec![]].into_iter().enumerate() {
            let input = egui::RawInput { screen_rect: Some(screen), events, time: Some(i as f64 * 0.05), ..Default::default() };
            let mut out = ctx.run_ui(input, |ui| { let r = ui.interact(screen, egui::Id::unique("map"), Sense::click_and_drag()); colony_flat(ui, &mut c, screen, &r, i as f64 * 50.0, &mut asked); });
            out.textures_delta.clear(); // there is no window to give them to
        }
        assert!(matches!(asked[..], [Ask::Choose("mall", true)]), "{} asks", asked.len());
        assert_eq!((c.x, c.y), (0.0, 0.0), "a press is not a drag");
    }
    #[test]
    fn there_is_no_car_without_a_ride() { assert!(Colony::default().track(5000.0).is_none()); }
    #[test]
    fn zooming_keeps_the_point_under_the_pointer() {
        let (mut c, area) = (Colony::default(), [4.0, 716.0, 12.0, 440.0]);
        let at = [300.0, 260.0];
        let was = view_colony(c.x, c.y, c.zoom, Some(area)).to_map(at);
        c.closer(1.6, at, area);
        let now = view_colony(c.x, c.y, c.zoom, Some(area)).to_map(at);
        assert!((was[0] - now[0]).abs() < 0.5 && (was[1] - now[1]).abs() < 0.5, "{was:?} {now:?}");
    }
    #[test]
    fn labels_say_only_what_is_known() {
        let none = statuses(None, &[]);
        assert_eq!(none.len(), 12);
        assert!(none.iter().all(|s| !s.2 && DISTRICTS.iter().any(|d| d.id == s.0)));
        let waiting = Member { id: "h:1".into(), agent: true, status: "active".into(), ..Member::default() };
        assert_eq!(statuses(None, &[waiting])[0].1, "1 agent · 1 working");
    }
    #[test]
    fn the_light_follows_the_hour() { assert_eq!([5, 6, 12, 19, 20].map(phase_at), [Phase::Night, Phase::Dawn, Phase::Day, Phase::Dusk, Phase::Night]); }
}
