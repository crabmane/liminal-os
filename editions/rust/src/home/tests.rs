//! The room and its PC used as a person would: by what a screen reader hears, by keys, and by what is saved.
use super::*;
use crate::app::{App, Start};
use crate::panels::tests::unnamed;
use crate::profile::tests::Saved;
use egui::accesskit::{Action, ActionRequest, TreeId, TreeUpdate};
use egui::{Event, Key, Modifiers};
use liminal_base::Clock;
use liminal_home::programs::{press, solve};

struct Glass { ctx: egui::Context, app: App, frame: eframe::Frame, time: f64, _saved: Saved }
impl Glass {
    fn with(desk: impl FnOnce(&Saved) -> Option<Desk>) -> Self {
        let (ctx, saved) = (egui::Context::default(), Saved::new());
        ctx.enable_accesskit();
        let mut app = App::with(&ctx, Start { profile: Some(saved.at.clone()), view: Some(View::RoomFlat), ..Default::default() });
        if let Some(d) = desk(&saved) { app.desk = Some(d); app.copy = None; }
        let mut g = Self { ctx, app, frame: eframe::Frame::_new_kittest(), time: 0.0, _saved: saved };
        g.draw(vec![]); g.app.say.clear();
        g
    }
    fn own() -> Self { Self::with(|_| Some(Desk::throwaway(Clock::system()).unwrap())) }
    fn draw(&mut self, events: Vec<Event>) -> TreeUpdate {
        self.time += 0.05;
        let input = egui::RawInput { screen_rect: Some(Rect::from_min_size(egui::Pos2::ZERO, vec2(1180.0, 1400.0))), events, focused: true, time: Some(self.time), ..Default::default() };
        let (ctx, app, frame) = (self.ctx.clone(), &mut self.app, &mut self.frame);
        let mut out = ctx.run_ui(input, |ui| {
            egui::Panel::right("desk").exact_size(300.0).show(ui, |ui| if app.panel.is_none() { app.room_desk(ui) });
            egui::CentralPanel::default().frame(egui::Frame::NONE).show(ui, |ui| if app.view == View::Room || matches!(app.view, View::RoomFlat | View::RoomPc) { app.your_room(ui, frame); });
        });
        out.textures_delta.clear();
        out.platform_output.accesskit_update.expect("a tree for screen readers")
    }
    fn room(&self) -> &Home { self.app.room_view.as_ref().unwrap() }
    fn both(&mut self) -> (&mut Home, &mut Desk) { (self.app.room_view.as_mut().unwrap(), self.app.desk.as_mut().unwrap()) }
    /// What the store holds, read again.
    fn kept(&self) -> Value { self.app.desk.as_ref().unwrap().stores().home.state().unwrap() }
    fn heard(&mut self, name: &str) -> bool { find(&self.draw(vec![]), name).is_some() }
    fn words(&mut self) -> String { self.draw(vec![]).nodes.iter().filter_map(|(_, n)| n.label().or(n.value())).collect::<Vec<_>>().join("\n") }
    fn press(&mut self, name: &str) {
        let t = self.draw(vec![]);
        let node = find(&t, name).unwrap_or_else(|| panic!("no control is heard as {name:?} among {:?}", t.nodes.iter().filter(|n| n.1.supports_action(Action::Click)).filter_map(|n| n.1.label()).collect::<Vec<_>>()));
        self.draw(vec![Event::AccessKitActionRequest(ActionRequest { action: Action::Click, target_tree: TreeId::ROOT, target_node: node, data: None })]);
        self.draw(vec![]);
    }
    fn focus(&mut self, name: &str) {
        let t = self.draw(vec![]);
        let node = t.nodes.iter().find(|(_, n)| n.label() == Some(name) && n.supports_action(Action::Focus)).unwrap_or_else(|| panic!("nothing to focus is heard as {name:?}")).0;
        self.draw(vec![Event::AccessKitActionRequest(ActionRequest { action: Action::Focus, target_tree: TreeId::ROOT, target_node: node, data: None })]);
        self.draw(vec![]);
    }
    fn key(&mut self, key: Key) { for pressed in [true, false] { self.draw(vec![Event::Key { key, physical_key: None, pressed, repeat: false, modifiers: Modifiers::NONE }]); } }
    fn write(&mut self, name: &str, words: &str) { self.focus(name); self.draw(vec![Event::Text(words.into())]); }
    fn click(&mut self, at: Pos2) { for pressed in [true, false] { self.draw(vec![Event::PointerMoved(at), Event::PointerButton { pos: at, button: egui::PointerButton::Primary, pressed, modifiers: Modifiers::NONE }]); } self.draw(vec![]); }
    fn sit(&mut self, program: Option<&'static str>) { let (h, _) = self.both(); let mut pc = pc::Pc::on(); if let Some(p) = program { pc = pc::Pc::new(Some(p)); } h.pc = Some(pc); for _ in 0..50 { self.draw(vec![]); } }
    fn open(&mut self, program: &str) { self.press("Start"); let about = liminal_home::pieces::PROGRAMS.iter().find(|p| p.id == program).unwrap(); self.press(&format!("{}: {}", about.name, about.about)); }
    /// Every control has a name, and no two are heard alike.
    fn plain(&mut self, place: &str) {
        let mut t = self.draw(vec![]);
        // The handles of scroll bars are egui's own and carry no name anywhere in this app: what they move is reached by its controls.
        t.nodes.retain(|(_, n)| n.role() != egui::Role::ScrollBar);
        assert_eq!(unnamed(&t), None, "{place}");
        let mut all: Vec<_> = t.nodes.iter().filter(|(_, n)| n.role() != egui::Role::Label && n.supports_action(Action::Click)).filter_map(|(_, n)| n.label()).collect();
        assert!(all.len() > 2, "{place} drew nothing");
        all.sort_unstable();
        if let Some(two) = all.windows(2).find(|w| w[0] == w[1]) { panic!("{place} has two controls heard as {:?}", two[0]); }
    }
}
fn demo() -> Value { json!({ "kind": "scripted", "script": [{ "say": "I will leave a short log.", "tool": { "name": "write_file", "arguments": { "path": "colony-log.md", "content": "# Colony log\n" } } }, { "say": "Done. The log is in the workspace." }] }) }
fn find(t: &TreeUpdate, name: &str) -> Option<egui::accesskit::NodeId> { t.nodes.iter().find(|(_, n)| n.label() == Some(name) && n.supports_action(Action::Click) && !n.is_disabled()).map(|n| n.0) }
fn things(v: &Value) -> usize { v["room"]["things"].as_array().unwrap().len() }

#[test]
fn every_control_of_the_room_and_of_its_pc_has_a_name_of_its_own() {
    let mut g = Glass::own();
    g.app.desk.as_ref().unwrap().harness().create_agent(&json!({ "name": "June", "provider": demo() })).unwrap();
    for title in ["Twice", "Twice"] { let (h, d) = g.both(); h.keep(d, |s| s.save_note(&json!({ "title": title, "text": "" }))).unwrap(); h.keep(d, |s| s.save_picture(&json!({ "name": title, "side": 16, "dots": "5".repeat(256) }))).unwrap(); }
    g.plain("the room");
    g.press("Decorate");
    for (i, tab) in ["Things", "Walls and floor", "Light", "You", "Ideas"].into_iter().enumerate() { let (h, _) = g.both(); h.tab = i; g.plain(tab); }
    for id in g.room().room.as_ref().unwrap().things.iter().map(|t| t.id.clone()).collect::<Vec<_>>() { let (h, _) = g.both(); h.choose(Some(id.clone())); g.plain(&id); }
    g.press("Done decorating");
    g.press("Use the PC");
    for _ in 0..50 { g.draw(vec![]); }
    g.plain("the desktop");
    g.press("Start"); g.plain("the start menu"); g.press("Start");
    for p in liminal_home::pieces::PROGRAMS { g.open(p.id); g.plain(p.name); }
    assert_eq!(pc::opened(g.room().pc.as_ref().unwrap()).len(), liminal_home::pieces::PROGRAMS.len());
}
#[test]
fn a_thing_is_placed_turned_put_away_and_brought_back_and_all_of_it_is_saved() {
    let mut g = Glass::own();
    let before = things(&g.kept());
    g.press("Decorate");
    let (h, _) = g.both();
    h.hold("plant_tall", None);
    g.draw(vec![]);
    // By keys alone: the thing in the hand starts in the middle of the room.
    let stage = g.draw(vec![]).nodes.iter().find(|(_, n)| n.role() == egui::Role::Application).unwrap().1.label().unwrap().to_owned();
    g.focus(&stage);
    for _ in 0..3 { g.key(Key::ArrowDown); }
    g.key(Key::Enter);
    let now = g.kept();
    assert_eq!((things(&now), g.app.say.as_str()), (before + 1, ""), "{}", g.app.say);
    let id = g.room().chosen.clone().expect("what was put down is chosen");
    let rot = |v: &Value| v["room"]["things"].as_array().unwrap().iter().find(|t| t["id"] == id).map(|t| t["rot"].as_i64().unwrap());
    let was = rot(&now).unwrap();
    g.key(Key::R);
    assert_eq!(rot(&g.kept()), Some((was + 1) % 4));
    g.key(Key::Delete);
    assert_eq!(rot(&g.kept()), None);
    g.press("Undo");
    assert_eq!(rot(&g.kept()), Some((was + 1) % 4));
    g.press("Redo");
    assert_eq!(things(&g.kept()), before);
    // A full room refuses one more in the words of the store, and nothing is saved.
    let (h, d) = g.both();
    for _ in before..home::MAX_THINGS { assert!(h.ask(d, json!({ "do": "add", "part": "plant_cactus", "x": 1.0, "z": 1.0, "rot": 0 }), "")); }
    let kept = g.kept();
    let (h, d) = g.both();
    h.hold("plant_tall", None);
    h.put_down(d, Spot { x: 2.0, z: 2.0, y: None, rot: None }, false);
    g.draw(vec![]);
    assert_eq!(g.app.say, format!("Your room holds {} things. Put something away first.", home::MAX_THINGS));
    assert_eq!(g.kept(), kept);
}
#[test]
fn a_copy_that_is_only_looked_at_shows_the_room_and_changes_nothing() {
    let mut g = Glass::with(|_| None);
    assert!(g.app.desk.as_ref().unwrap().look);
    let files = |g: &Glass| g._saved.prints();
    let (before, kept) = (files(&g), g.kept());
    assert!(g.words().contains(crate::session::LOOK_ONLY));
    for closed in ["Decorate", "Undo", "Redo"] { assert!(!g.heard(closed), "{closed} is open on a copy"); }
    let lamp = g.room().room.as_ref().unwrap().things.iter().find(|t| t.part.switch.is_some() && t.part.id.contains("lamp")).unwrap().id.clone();
    let (h, d) = g.both();
    h.do_with(d, &lamp);
    assert_eq!(h.say.as_deref(), Some(crate::session::LOOK_ONLY));
    h.hold("plant_tall", None);
    h.put_down(d, Spot { x: 2.0, z: 2.0, y: None, rot: None }, false);
    assert_eq!(h.say.as_deref(), Some(crate::session::LOOK_ONLY));
    g.sit(None);
    for p in liminal_home::pieces::PROGRAMS { g.open(p.id); g.plain(p.name); }
    for closed in ["New note", "Save", "Hang it in my room", "Tidy icons", "Send"] { assert!(!g.heard(closed), "{closed} is open on a copy"); }
    let d = g.app.desk.as_mut().unwrap();
    assert_eq!(chat::send(d, "a", "b", "Hello").unwrap_err().0, crate::session::LOOK_ONLY);
    assert_eq!((g.kept(), files(&g)), (kept, before));
}
#[test]
fn a_note_saves_itself_and_is_removed_after_a_second_press() {
    let mut g = Glass::own();
    g.sit(Some("notes"));
    g.write("Title", "Door code");
    assert!(g.kept()["notes"].as_array().unwrap().is_empty(), "it waits until the typing stops");
    for _ in 0..20 { g.draw(vec![]); }
    assert_eq!(g.kept()["notes"][0]["title"], "Door code");
    // What is typed last is saved by standing up as well.
    g.write("Note", "Ask Ada");
    g.press("Stand up");
    assert_eq!(g.kept()["notes"][0]["text"], "Ask Ada");
    assert!(g.room().pc.is_none());
    g.sit(Some("hypernet"));
    g.write("Address", "/crew/nobody"); g.press("Go");
    assert!(!g.words().contains("Ask Ada"), "a note is never on a page");
    g.open("notes");
    g.press("Remove this note");
    assert_eq!(g.kept()["notes"].as_array().unwrap().len(), 1);
    g.press("Press again to remove this note");
    assert!(g.kept()["notes"].as_array().unwrap().is_empty());
}
#[test]
fn a_picture_is_drawn_with_keys_saved_and_hung_on_the_wall() {
    let mut g = Glass::own();
    g.sit(Some("pad"));
    g.press("Line");
    g.focus("Drawing, 16 by 16 dots. Arrow keys move, Space or Enter draws.");
    g.key(Key::Space);
    for _ in 0..3 { g.key(Key::ArrowRight); }
    g.key(Key::Space);
    g.press("Save");
    let pic = g.kept()["pictures"][0].clone();
    assert_eq!((pic["name"].as_str(), pic["dots"].as_str().map(|d| d.matches('5').count())), (Some("My picture"), Some(4)));
    g.press("Use as wallpaper");
    assert_eq!(g.kept()["desk"]["picture"], pic["id"]);
    g.press("Hang it in my room");
    assert!(g.room().pc.is_none() && g.room().decorating);
    assert_eq!(g.app.say, "Your picture is in your hand. Press a wall to hang it.");
    let before = things(&g.kept());
    let (h, d) = g.both();
    h.put_down(d, Spot { x: 1.2, z: 0.0, y: Some(1.9), rot: Some(0) }, false);
    g.draw(vec![]);
    let kept = g.kept();
    assert_eq!(things(&kept), before + 1, "{}", g.app.say);
    assert_eq!(kept["room"]["things"].as_array().unwrap().last().unwrap()["pic"], pic["id"]);
    // By the pointer: a press is a dot, and a drag is one step to undo.
    g.press("Done decorating");
    g.sit(Some("pad"));
    g.press("Clear");
    g.press("Pen");
    let t = g.draw(vec![]);
    let b = t.nodes.iter().find(|(_, n)| n.role() == egui::Role::Canvas).unwrap().1.bounds().unwrap();
    g.click(pos2(b.x0 as f32 + 4.0, b.y0 as f32 + 4.0));
    let dots = |g: &Glass| g.room().night.pad.steps.now.clone();
    assert!(format!("{:?}", dots(&g)).contains("dots: \"5...."), "{:?}", dots(&g));
    g.press("Undo");
    assert!(!format!("{:?}", dots(&g)).contains("dots: \"5"));
}
#[test]
fn the_puzzle_can_be_finished_and_the_settings_are_kept() {
    let mut g = Glass::own();
    g.sit(Some("floor"));
    let name = |i: usize, b: u32| format!("Window row {}, column {}, {}", i / 5 + 1, i % 5 + 1, if b >> i & 1 == 1 { "lit" } else { "dark" });
    let t = g.draw(vec![]);
    let mut board = (0..25).fold(0u32, |b, i| if find(&t, &name(i, u32::MAX)).is_some() { b | 1 << i } else { b });
    let way = solve(board).unwrap();
    assert!(g.words().contains(&format!("Moves: 0  ·  Can be done in {}", way.len())));
    for i in &way { g.press(&name(*i, board)); board = press(board, *i); }
    assert!(g.words().contains(&format!("Every window is dark. Shift over in {} moves, the fewest there is.", way.len())));
    g.open("control");
    g.press("Colour: Mint");
    g.press("Screen lines");
    assert_eq!((g.kept()["desk"]["accent"].as_str(), &g.kept()["desk"]["scan"]), (Some("mint"), &json!(false)));
    // An icon that is moved keeps its place, and tidying puts all of them back.
    let (h, d) = g.both();
    h.set_desk(d, json!({ "icons": { "notes": [2, 1] } })).unwrap();
    g.press("Tidy icons");
    assert_eq!(g.kept()["desk"]["icons"], json!({}));
}
#[test]
fn a_panel_of_the_station_is_opened_by_standing_up() {
    let mut g = Glass::own();
    g.sit(Some("station"));
    let t = g.draw(vec![]);
    let label = t.nodes.iter().filter_map(|(_, n)| n.label()).find(|l| l.starts_with("STF")).expect("the staff panel is listed").to_owned();
    g.press(&label);
    assert_eq!((g.app.panel.as_deref(), g.app.view), (Some("staff"), View::Flat));
    assert!(g.room().pc.is_none());
}
#[test]
fn a_message_to_a_scripted_agent_is_a_task_that_asks_before_it_writes() {
    let mut g = Glass::own();
    g.app.desk.as_ref().unwrap().harness().create_agent(&json!({ "name": "June", "provider": demo() })).unwrap();
    g.sit(Some("chat"));
    assert!(g.words().contains("Scripted (not AI): it plays a fixed demo and does not read your words."));
    g.press("Make a place for our chats");
    g.write("Message to June", "Write a log");
    g.press("Send");
    let wait = |g: &mut Glass, name: &str| { let end = std::time::Instant::now() + Duration::from_secs(20); while !g.heard(name) { assert!(std::time::Instant::now() < end, "waited too long for {name}: {}", g.words()); std::thread::sleep(Duration::from_millis(30)); } };
    wait(&mut g, "Approve this write: Write a log");
    g.plain("a chat that waits for leave");
    let task = g.app.desk.as_ref().unwrap().harness().approvals("pending").unwrap()[0].task_id.clone();
    let file = g.app.desk.as_ref().unwrap().harness().projects().unwrap()[0].workspace.join("colony-log.md");
    assert!(!file.exists(), "nothing is written before it is approved");
    g.press("Approve this write: Write a log");
    let end = std::time::Instant::now() + Duration::from_secs(20);
    while !g.app.desk.as_ref().unwrap().harness().task(&task).unwrap().ended() { assert!(std::time::Instant::now() < end); std::thread::sleep(Duration::from_millis(30)); g.draw(vec![]); }
    assert!(file.exists());
    let answer = g.app.desk.as_ref().unwrap().harness().task(&task).unwrap().result.unwrap();
    for _ in 0..5 { g.draw(vec![]); }
    assert!(g.words().contains(&answer), "{}", g.words());
    let talks = |g: &Glass| g.app.desk.as_ref().unwrap().stores().home.talks(&g.app.desk.as_ref().unwrap().harness().agents().unwrap()[0].id.as_str().into()).unwrap().len();
    assert_eq!(talks(&g), 1);
    g.press("Clear this chat"); g.press("Press again to clear");
    assert_eq!(talks(&g), 0);
    assert!(g.app.desk.as_ref().unwrap().harness().task(&task).is_ok(), "the task stays in the record");
}
#[test]
fn the_pages_of_the_station_are_walked_by_their_links() {
    let mut g = Glass::own();
    g.app.desk.as_ref().unwrap().harness().create_agent(&json!({ "name": "June", "provider": demo() })).unwrap();
    g.app.desk.as_mut().unwrap().touched();
    g.app.reading = Some(g.app.desk.as_ref().unwrap().reading().unwrap());
    g.sit(Some("hypernet"));
    g.press("The crew"); g.press("June");
    let page = g.words();
    assert!(page.contains("The homepage of an agent") && page.contains("Hypernet - June, title bar"), "{page}");
    assert!(g.draw(vec![]).nodes.iter().any(|(_, n)| n.label() == Some("Address") && n.value() == Some("hyper://crew/june")));
    g.press("Back"); g.press("Back"); g.press("My page");
    assert!(g.words().contains("Notes are private and are not shown here."));
    g.press("Back"); g.press("Forward"); g.press("Home"); g.press("Help");
    assert!(g.words().contains("walks about the room"));
}
#[test]
fn the_page_of_your_room_leads_to_the_room_and_to_its_pc() {
    let mut g = Glass::own();
    for (heard, to) in [("Go to your room", View::Room), ("Straight to the PC", View::RoomPc)] {
        let (mut panels, mut open) = (crate::panels::Panels::default(), None);
        let mut draw = |g: &mut Glass, events: Vec<Event>| {
            let (ctx, app) = (g.ctx.clone(), &mut g.app);
            let input = egui::RawInput { screen_rect: Some(Rect::from_min_size(egui::Pos2::ZERO, vec2(620.0, 1400.0))), events, focused: true, ..Default::default() };
            let mut out = ctx.run_ui(input, |ui| { egui::CentralPanel::default().show(ui, |ui| { panels.show(ui, "home", app.desk.as_mut(), "", &mut app.say, &mut open); }); });
            out.textures_delta.clear();
            out.platform_output.accesskit_update.unwrap()
        };
        let t = draw(&mut g, vec![]);
        assert_eq!(unnamed(&t), None);
        let node = find(&t, heard).unwrap_or_else(|| panic!("{heard} is not among {:?}", t.nodes.iter().filter_map(|n| n.1.label()).collect::<Vec<_>>()));
        draw(&mut g, vec![Event::AccessKitActionRequest(ActionRequest { action: Action::Click, target_tree: TreeId::ROOT, target_node: node, data: None })]);
        assert!(g.app.to_room(&open.expect("the button leads somewhere")));
        assert_eq!(g.app.view, to);
    }
}
