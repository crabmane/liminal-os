use super::*;
use crate::session::Desk;
use liminal_base::Clock;
const ADA: &str = "0b6f1c1e-1111-4222-8333-944455556666";
struct Dir(PathBuf);
impl Drop for Dir { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
fn dir() -> Dir { let d = std::env::temp_dir().join(format!("liminal-rooms3d-{}", liminal_base::ids::uuid())); fs::create_dir_all(&d).unwrap(); Dir(d) }
fn put(d: &Dir, name: &str, bytes: impl AsRef<[u8]>) -> String { let p = d.0.join(name); fs::write(&p, bytes).unwrap(); p.to_string_lossy().into_owned() }
const AHEAD: Held = Held { ahead: 1.0, side: 0.0, turn: 0.0 };

#[test]
fn the_visitor_walks_from_the_desk_to_the_concourse_and_uses_what_is_near() {
    let mut v = Visit::default();
    assert_eq!((v.place_name(), v.near()), ("ARCHIVE 01", None));
    for _ in 0..40 { v.step(AHEAD, 0.05); }
    assert!(v.me.z < -1.5 && v.me.z > DESK[2], "the desk stops the visitor at {}", v.me.z);
    assert_eq!(v.near().unwrap().0, Panel::Note);
    v.open(Panel::Note);
    assert!(!v.step(AHEAD, 0.5), "nobody walks while a panel is open");
    v.close();
    v.me.yaw = std::f32::consts::PI;
    v.me.z = 3.2;
    for _ in 0..60 { v.step(AHEAD, 0.05); }
    assert_eq!(v.place_name(), "CENTRAL ATRIUM");
    v.me = Pose { x: 3.7, z: 10.3, yaw: 0.0 };
    assert_eq!(v.near().unwrap().0, Panel::Directory);
    v.me.x = -3.7;
    assert_eq!(v.near().unwrap().0, Panel::Report);
    let was = v.me;
    v.go_court();
    v.step(AHEAD, 100.0);
    assert_eq!((v.court.z, v.near(), v.place_name()), (-37.0, None, "MOTOR COURT"));
    v.back();
    assert_eq!(v.me, was, "the visitor is where they were left");
    v.go_flight();
    v.flight.steer([0.0, 1.0, 0.0], 0.1);
    assert!(v.flight.airborne);
    v.back(); v.go_flight();
    assert!(!v.flight.airborne, "a ride lasts for its visit");
}
#[test]
fn the_note_is_kept_in_this_profile_and_a_draft_is_not_lost() {
    let (root, other) = (dir(), dir());
    let mut v = Visit::new(Some(&root.0), true);
    v.open(Panel::Note);
    v.note.text = "The lift hums in B flat.".into();
    v.close(); v.open(Panel::Note);
    assert_eq!(v.note.status(), "Unsaved draft. Kept until you quit.");
    assert_eq!(v.save_note().unwrap(), "Saved locally.");
    let file = root.0.join(FOLDER).join(preview_note::FILE);
    assert_eq!(fs::read_to_string(&file).unwrap(), "The lift hums in B flat.");
    v.note.text = "x".repeat(preview_note::LIMIT + 1);
    assert_eq!(v.save_note().unwrap_err().0, "Note exceeds 8 KiB. Nothing saved.");
    assert_eq!(fs::read_to_string(&file).unwrap(), "The lift hums in B flat.");
    // A note of the Godot edition: a draft first, and its own file is left as it is.
    let theirs = put(&other, preview_note::FILE, "From the other edition.");
    assert!(v.bring_note(&theirs).unwrap_err().0.starts_with("There is an unsaved draft."));
    v.note.text = "The lift hums in B flat.".into();
    v.bring_note(&theirs).unwrap();
    assert!(v.note.draft() && fs::read_to_string(&file).unwrap() == "The lift hums in B flat.");
    v.save_note().unwrap();
    assert_eq!((fs::read_to_string(&file).unwrap(), fs::read_to_string(&theirs).unwrap()), ("From the other edition.".to_owned(), "From the other edition.".to_owned()));
    for bad in [put(&other, "long.txt", vec![b'a'; preview_note::LIMIT + 1]), put(&other, "odd.txt", [0xff, 0xfe]), "archive-preview-v1.txt".into(), other.0.to_string_lossy().into_owned()] { assert!(v.bring_note(&bad).is_err(), "{bad}"); }
    // One that is too long is left alone, and saving is off.
    fs::write(&file, vec![b'a'; preview_note::LIMIT + 1]).unwrap();
    let mut v = Visit::new(Some(&root.0), true);
    v.open(Panel::Note);
    assert!(!v.note.editable() && v.save_note().is_err() && v.bring_note(&theirs).is_err());
    assert_eq!(fs::metadata(&file).unwrap().len(), preview_note::LIMIT as u64 + 1);
}
#[test]
fn a_traveler_signs_in_from_a_file_and_out_again() {
    let (root, other) = (dir(), dir());
    let mut v = Visit::new(Some(&root.0), true);
    v.open(Panel::Card);
    assert!(v.card_said.starts_with("Nobody is signed in.") && !v.can_sign_in() && v.sign_in().is_err());
    let theirs = put(&other, "traveler-v1.json", traveler::card(ADA, "Ada").unwrap());
    v.bring_card(&theirs).unwrap();
    assert!(v.can_sign_in() && v.card == Kept::Nobody, "nothing is kept before the press");
    let before = v.mall().1;
    v.sign_in().unwrap();
    assert!(v.card_said.starts_with("Saved: the ID and the name, nothing else.") && v.mall().1 > before && v.mall().0.signs.iter().any(|s| s.words == "Visitor: Ada"));
    let again = Visit::new(Some(&root.0), true);
    assert_eq!(again.card, Kept::Here { id: ADA.into(), name: "Ada".into() });
    assert!(v.read_crew(&put(&other, "crew.json", "{}")).is_err() && v.offered.is_empty() && v.card_said.contains("Ada is signed in."));
    v.sign_out().unwrap();
    assert!(!root.0.join(FOLDER).join(traveler::FILE).exists() && Path::new(&theirs).exists() && !v.mall().0.signs.iter().any(|s| s.words.starts_with("Visitor")));
    // A card that cannot be read is left as it is.
    fs::write(root.0.join(FOLDER).join(traveler::FILE), "{\"format\":\"else\"}").unwrap();
    let mut v = Visit::new(Some(&root.0), true);
    assert!(v.card == Kept::Unreadable && v.bring_card(&theirs).is_err() && v.sign_out().is_err());
    assert_eq!(fs::read_to_string(root.0.join(FOLDER).join(traveler::FILE)).unwrap(), "{\"format\":\"else\"}");
}
#[test]
fn nothing_is_kept_where_the_profile_is_only_looked_at() {
    let (root, other) = (dir(), dir());
    let theirs = put(&other, "traveler-v1.json", traveler::card(ADA, "Ada").unwrap());
    for mut v in [Visit::new(Some(&root.0), false), Visit::default()] {
        v.open(Panel::Note);
        v.note.text = "x".into();
        assert_eq!(v.save_note().unwrap_err().0, NO_PROFILE);
        v.bring_card(&theirs).unwrap();
        assert!(!v.can_sign_in() && v.sign_in().is_err() && v.sign_out().is_err());
    }
    assert_eq!(fs::read_dir(&root.0).unwrap().count(), 0);
}
#[test]
fn a_report_is_read_once_and_told() {
    let other = dir();
    let mut v = Visit::default();
    v.open(Panel::Report);
    v.read_report(&put(&other, "no.json", "{}"));
    assert_eq!(v.report, core_snapshot::REFUSED);
    v.read_report("report.json");
    assert_eq!(v.report, "Choose a non-hidden local JSON report.");
    v.close();
    assert!(v.report.is_empty());
}
#[test]
fn every_panel_has_a_name_for_each_control() {
    use crate::panels::tests::unnamed;
    let d = Desk::throwaway(Clock::fixed(1_797_000_000_000)).unwrap();
    let mut v = Visit::new(Some(&d.root), true);
    let ctx = eframe::egui::Context::default();
    ctx.enable_accesskit();
    let mut say = String::new();
    for p in [Panel::Note, Panel::Card, Panel::Report] {
        v.open(p);
        let mut out = ctx.run_ui(eframe::egui::RawInput::default(), |ui| { eframe::egui::CentralPanel::default().show(ui, |ui| match p { Panel::Note => view::note(ui, &mut v, &mut say), Panel::Card => view::card(ui, &mut v, &mut say), _ => view::report(ui, &mut v) }); });
        out.textures_delta.clear();
        assert_eq!(unnamed(&out.platform_output.accesskit_update.unwrap()), None, "{p:?}");
    }
}
