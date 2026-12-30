//! The 3D rooms: what only the Godot 3D edition had on the screen (archive.gd, atrium.gd, motor_court.gd,
//! freight.gd). One visitor walks an archive and the concourse behind it, keeps one note and one traveler
//! card, reads CORE reports, and goes from the directory to a court by the road, to a cargo ride over the
//! roofs, or to this app's own city. This file is the visit without a window; `places` is what stands
//! there and `view` draws it. Nothing here runs an agent, and nothing is asked of any other computer.
//! Left out: the request to the desktop edition's local observer (this app has those counts in its own
//! records), and the request for the weather, so the court's rain is scenery and says so.
pub mod places;
mod view;
pub use view::Rooms;
#[cfg(test)]
mod tests;
use liminal_base::{fail, files, Fail, Res};
use liminal_core::chosen_file::read_chosen;
use liminal_worlds::core_snapshot;
use liminal_worlds::freight::Flight;
use liminal_worlds::preview_note::{self, Note};
use liminal_worlds::traveler::{self, Entry, Kept};
use places::{Place, ARCHIVE_START, ATRIUM_START, DESK, DIRECTORY, REPORTS, THRESHOLD};
use std::fs;
use std::path::{Path, PathBuf};

/// This edition's own folder for the note and the card, in its own profile. The Godot edition's folder is never opened by itself.
pub const FOLDER: &str = "rooms-3d";
pub const NO_PROFILE: &str = "No profile is open for changes, so nothing can be kept here.";
const BODY: f32 = 0.28;
const REACH: f32 = 2.1;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Where { Mall, Court, Flight }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Panel { Note, Card, Directory, Report }
/// What is held down: ahead, to the right, and turning right, each from -1 to 1.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Held { pub ahead: f32, pub side: f32, pub turn: f32 }
/// Somebody's eyes. The yaw grows to the right, as in the city.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pose { pub x: f32, pub z: f32, pub yaw: f32 }
impl Pose {
    fn step(&mut self, h: Held, speed: f32, turn: f32, dt: f32) -> (f32, f32) {
        self.yaw += h.turn * turn * dt;
        let long = h.ahead.hypot(h.side);
        if long == 0.0 { return (0.0, 0.0); }
        let (k, (s, c)) = (speed * dt / long, self.yaw.sin_cos());
        ((s * h.ahead + c * h.side) * k, (-c * h.ahead + s * h.side) * k)
    }
    fn to(&self, p: [f32; 3]) -> f32 { (self.x - p[0]).hypot(self.z - p[2]) }
}

pub struct Visit {
    pub at: Where, pub me: Pose, pub panel: Option<Panel>, pub note: Note, pub card: Kept, pub offered: Vec<Entry>, pub chosen: usize, pub card_said: String, pub report: String,
    pub court: Pose, /** Seconds of the tour, while it runs. */ pub tour: Option<f32>, pub flight: Flight, folder: Option<PathBuf>, /** Whether this profile may be written. */ writes: bool, mall: Place, revision: u64, /** What is typed in the panels' file fields. */ pub path: [String; 5],
}
impl Default for Visit { fn default() -> Self { Self::new(None, false) } }
impl Visit {
    /// `root` is this edition's profile; without one the rooms can be walked and nothing is kept.
    pub fn new(root: Option<&Path>, writes: bool) -> Self {
        let folder = root.map(|r| r.join(FOLDER));
        let card = folder.as_ref().map_or(Kept::Nobody, |f| match read(&f.join(traveler::FILE)) { Ok(b) => traveler::kept(b.as_deref()), Err(_) => Kept::Unreadable });
        let mall = places::mall(&card.visitor());
        Self { at: Where::Mall, me: Pose { x: ARCHIVE_START.0, z: ARCHIVE_START.1, yaw: 0.0 }, panel: None, note: Note::default(), card, offered: vec![], chosen: 0, card_said: String::new(), report: String::new(),
            court: Pose { x: 0.45, z: 10.8, yaw: 0.035 }, tour: None, flight: Flight::new(), folder, writes, mall, revision: 1, path: Default::default() }
    }
    pub fn writes(&self) -> bool { self.writes && self.folder.is_some() }
    pub fn mall(&self) -> (&Place, u64) { (&self.mall, self.revision) }
    pub fn in_atrium(&self) -> bool { self.me.z > THRESHOLD }
    pub fn place_name(&self) -> &'static str { match self.at { Where::Court => "MOTOR COURT", Where::Flight => "ROOFLINE EXPRESS", Where::Mall if self.in_atrium() => "CENTRAL ATRIUM", Where::Mall => "ARCHIVE 01" } }
    pub fn step(&mut self, h: Held, dt: f32) -> bool {
        if self.panel.is_some() || h == Held::default() { return false; }
        match self.at {
            Where::Mall => {
                let (mut left, was) = (dt, self.me);
                while left > 1e-4 {
                    let part = left.min(0.05);
                    let (dx, dz) = self.me.step(h, 3.0, 1.8, part);
                    if !self.mall.solid(self.me.x + dx, self.me.z, BODY) { self.me.x += dx; }
                    if !self.mall.solid(self.me.x, self.me.z + dz, BODY) { self.me.z += dz; }
                    left -= part;
                }
                was != self.me
            }
            Where::Court => { let (dx, dz) = self.court.step(h, 3.3, 1.32, dt); self.court.x = (self.court.x + dx).clamp(-2.7, 4.0); self.court.z = (self.court.z + dz).clamp(-37.0, 12.0); true }
            Where::Flight => false,
        }
    }
    /// What is within reach, and the words of its button.
    pub fn near(&self) -> Option<(Panel, &'static str)> {
        if self.at != Where::Mall { return None; }
        [(DESK, Panel::Note, "Open the notebook"), (DIRECTORY, Panel::Directory, "Read the directory"), (REPORTS, Panel::Report, "Read a CORE report")].into_iter().find(|n| self.me.to(n.0) < REACH).map(|n| (n.1, n.2))
    }
    pub fn open(&mut self, p: Panel) {
        if self.panel == Some(p) { return; }
        self.panel = Some(p);
        match p {
            // A draft is kept until the app is closed; without one the note is read again.
            Panel::Note => if !self.note.draft() { self.read_note(); },
            Panel::Card => { self.offered.clear(); self.card_said = self.card.words(); }
            Panel::Report => self.report = "Choose a CORE report file. It is read once and never saved here.".into(),
            Panel::Directory => {}
        }
    }
    pub fn close(&mut self) { self.panel = None; self.report.clear(); self.offered.clear(); }
    pub fn go(&mut self, to: (f32, f32)) { self.me = Pose { x: to.0, z: to.1, yaw: 0.0 }; self.at = Where::Mall; self.close(); }
    pub fn go_archive(&mut self) { self.go(ARCHIVE_START); }
    pub fn go_atrium(&mut self) { self.go(ATRIUM_START); }
    pub fn go_court(&mut self) { self.close(); self.at = Where::Court; self.court = Pose { x: 0.45, z: 10.8, yaw: 0.035 }; self.tour = None; }
    pub fn go_flight(&mut self) { self.close(); self.at = Where::Flight; self.flight = Flight::new(); }
    /// Back to where the visitor was left. A flight and its cargo last for the visit alone.
    pub fn back(&mut self) { self.at = Where::Mall; self.tour = None; }
    /// The court's camera: the visitor's, or the tour's own way past the road.
    pub fn court_eye(&self) -> ([f32; 3], f32, f32) {
        match self.tour { Some(t) => ([1.25 * t.sin(), 1.47 + 0.19 * t.cos(), -10.0 + 21.0 * t.cos()], 0.19 + 0.31 * t.sin(), 0.025), None => ([self.court.x, 1.52, self.court.z], self.court.yaw, 0.0) }
    }

    fn read_note(&mut self) {
        self.note = match self.folder.as_ref().map(|f| read(&f.join(preview_note::FILE))) { Some(Ok(b)) => Note::open(b.as_deref()), None => Note::open(None), Some(Err(_)) => Note::open(Some(&[0; preview_note::LIMIT + 1])) };
    }
    fn keep(&self, name: &str, text: &str, refusal: &str) -> Res<()> {
        let Some(folder) = self.folder.as_ref().filter(|_| self.writes) else { fail!("{NO_PROFILE}") };
        fs::create_dir_all(folder).map_err(Fail::from).and_then(|()| files::replace(&folder.join(name), text)).map_err(|_| Fail::new(refusal))
    }
    pub fn save_note(&mut self) -> Res<String> {
        if !self.writes() { fail!("{NO_PROFILE}"); }
        let mut next = self.note.clone();
        let text = next.save()?.to_owned();
        self.keep(preview_note::FILE, &text, "Save failed. Draft not saved.")?;
        self.note = next;
        Ok("Saved locally.".into())
    }
    /// The text of a Godot 3D note, as an unsaved draft here. The file it came from is only read.
    pub fn bring_note(&mut self, path: &str) -> Res<String> {
        if !self.note.editable() { fail!("{}", self.note.status()); }
        if self.note.draft() { fail!("There is an unsaved draft. Save it first, or put its words back."); }
        let Some(bytes) = read_chosen(&crate::panels::typed_file(path)?, preview_note::LIMIT as u64) else { fail!("There is no note of at most 8 KiB at that path.") };
        let Ok(text) = String::from_utf8(bytes) else { fail!("That file is not text. Nothing was changed.") };
        self.note.text = text;
        Ok("Brought in as a draft. Nothing is kept until you save it.".into())
    }
    pub fn read_crew(&mut self, path: &str) -> Res<()> { self.offer(traveler::read_file(path.trim())) }
    /// The card kept by the Godot 3D edition, offered like a line of a crew file.
    pub fn bring_card(&mut self, path: &str) -> Res<()> {
        let bytes = read_chosen(&crate::panels::typed_file(path)?, 4096);
        self.offer(match bytes.map(|b| traveler::kept(Some(&b))) { Some(Kept::Here { id, name }) => Ok(vec![Entry { id, name, profession: String::new() }]), _ => Err(Fail::new("That is not a traveler card of the Godot 3D edition.")) })
    }
    fn offer(&mut self, list: Res<Vec<Entry>>) -> Res<()> {
        if self.card == Kept::Unreadable { fail!("{}", self.card.words()); }
        match list { Ok(l) => { self.offered = l; self.choose(0); Ok(()) } Err(e) => { self.offered.clear(); self.card_said = format!("{e}\n{}", self.card.words()); Err(e) } }
    }
    /// What signing in the chosen one would do. Nothing is saved until Sign in is pressed.
    pub fn choose(&mut self, i: usize) { if let Some(e) = self.offered.get(i) { self.chosen = i; self.card_said = self.card.offer(e).0; } }
    pub fn can_sign_in(&self) -> bool { self.writes() && self.offered.get(self.chosen).is_some_and(|e| self.card.offer(e).1) }
    fn signed(&mut self, now: Kept, said: &str) { self.card = now; self.offered.clear(); self.card_said = format!("{said}{}", self.card.words()); self.mall = places::mall(&self.card.visitor()); self.revision += 1; }
    pub fn sign_in(&mut self) -> Res<()> {
        let Some(e) = self.offered.get(self.chosen).filter(|_| self.can_sign_in()).cloned() else { fail!("{}", if self.writes() { "Choose who signs in." } else { NO_PROFILE }) };
        let Some(text) = traveler::card(&e.id, &e.name) else { fail!("{}", traveler::UNSAVED) };
        self.keep(traveler::FILE, &text, traveler::UNSAVED)?;
        self.signed(Kept::Here { id: e.id, name: e.name }, traveler::KEPT);
        Ok(())
    }
    pub fn sign_out(&mut self) -> Res<()> {
        if self.card == Kept::Unreadable { fail!("{}", self.card.words()); }
        let Some(folder) = self.folder.as_ref().filter(|_| self.writes) else { fail!("{NO_PROFILE}") };
        match fs::remove_file(folder.join(traveler::FILE)) { Err(e) if !files::missing(&e) => fail!("Could not remove the traveler card. Nothing changed."), _ => {} }
        self.signed(Kept::Nobody, traveler::LEFT);
        Ok(())
    }
    /// A report is what some runtime wrote at one moment, never a live task.
    pub fn read_report(&mut self, path: &str) { self.report = core_snapshot::read_file(path.trim()).map_or_else(|e| e.0, |r| core_snapshot::describe(&r, "")); }
}
/// A small file of this folder, nothing where there is none. More than a note's length is no note and no card.
fn read(file: &Path) -> Res<Option<Vec<u8>>> {
    if fs::symlink_metadata(file).is_err_and(|e| files::missing(&e)) { return Ok(None); }
    read_chosen(file, preview_note::LIMIT as u64).map(Some).ok_or_else(|| Fail::new("That file cannot be read."))
}
