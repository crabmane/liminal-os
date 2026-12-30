//! The studios and what is said to the outside: websites, media, clients, research and the crew's chat.
use super::parts::*;
use super::tests::{words, Glass};
use super::*;
use liminal_base::{ids, json, Clock};

fn new() -> Desk { Desk::throwaway(Clock::system()).unwrap() }
fn no(r: Res<String>) -> String { r.expect_err("refused").0 }
fn project(d: &mut Desk) -> String { if d.harness().projects().unwrap().is_empty() { command::create_project(d, "Night log").unwrap(); } d.harness().projects().unwrap()[0].id.clone() }
/// A new folder of this test's own, gone when it ends.
struct Room(std::path::PathBuf);
impl Room { fn new() -> Self { let at = std::env::temp_dir().join(format!("liminal-studio-{}", ids::uuid())); std::fs::create_dir(&at).unwrap(); Self(at) } fn at(&self, n: &str) -> String { self.0.join(n).display().to_string() } }
impl Drop for Room { fn drop(&mut self) { std::fs::remove_dir_all(&self.0).ok(); } }

/// Something in every studio, for the tests that look at a busy world.
pub fn fill(d: &mut Desk) {
    let p = project(d);
    // Two sites of one name: the controls of each must still be told apart.
    for folder in ["site", "annex"] {
        let (id, _) = sites::create(d, &json!({ "projectId": p, "name": "Night mall", "folder": folder, "brief": "Say when the lamps go out." })).unwrap();
        sites::starter(d, &id, &site(d, &id)["revision"]).unwrap();
        sites::check(d, &id).unwrap();
    }
    for (kind, name) in [("script", "Night walk"), ("script", "Night walk"), ("image", "The atrium"), ("video", "Lamps")] { studio::create(d, &json!({ "projectId": p, "kind": kind, "name": name, "brief": "Slow and quiet." })).unwrap(); }
    let id = made(d, "The atrium");
    let work = d.harness().project(&p).unwrap().workspace;
    for (name, tint) in [("one.png", 1), ("two.png", 2)] {
        std::fs::write(work.join(name), png(tint)).unwrap();
        let r = item(d, &id)["revision"].clone();
        studio::register(d, &id, name, &r).unwrap();
        tended(d, "media").unwrap();
    }
}
/// The answer of what runs on a thread of its own.
fn tended(d: &mut Desk, key: &str) -> Res<String> {
    let end = std::time::Instant::now() + std::time::Duration::from_secs(20);
    loop { if let Some(x) = studio::done(d, key) { return x; } assert!(std::time::Instant::now() < end, "{key} never answered"); std::thread::sleep(std::time::Duration::from_millis(10)); }
}
/// The first bytes of a picture, which is what one is known by, and something of its own.
fn png(tint: u8) -> Vec<u8> { let mut v = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x01\0\0\0\x01\x08\x02\0\0\0".to_vec(); v.push(tint); v }
fn item(d: &Desk, id: &str) -> Value { d.harness().production(&id.into()).unwrap() }
fn made(d: &Desk, name: &str) -> String { s(d.harness().productions().unwrap().iter().find(|p| p["name"] == name).unwrap(), "id").to_owned() }

fn site(d: &Desk, id: &str) -> Value { d.harness().site(&id.into()).unwrap() }
#[test]
fn a_site_is_approved_for_exactly_its_files_and_only_then_copied_out() {
    let (mut d, room) = (new(), Room::new());
    let p = project(&mut d);
    let (id, said) = sites::create(&mut d, &json!({ "projectId": p, "name": "Night mall", "folder": "site", "brief": "" })).unwrap();
    assert_eq!(said, "Started “Night mall”. Its files go in site/.");
    let rev = |d: &Desk| site(d, &id)["revision"].clone();
    let r = rev(&d);
    assert!(sites::starter(&mut d, &id, &r).unwrap().starts_with("Starter pages written: index.html"));
    let sha = |d: &Desk| s(&site(d, &id)["now"], "sha").to_owned();
    let (h, r) = (sha(&d), rev(&d));
    assert_eq!(no(sites::submit(&mut d, &id, &h, &r)), "Check these files first. The last check was for other files, or there is none.");
    assert!(sites::check(&mut d, &id).unwrap().starts_with("Checked: "));
    sites::submit(&mut d, &id, &h, &r).unwrap();
    // Changed after it was read on the screen: the approval is refused, and again until the new files are checked.
    let page = d.harness().project(&p).unwrap().workspace.join("site/index.html");
    let was = std::fs::read_to_string(&page).unwrap();
    std::fs::write(&page, format!("{was}<!-- later -->")).unwrap();
    let r = rev(&d);
    assert_eq!(no(sites::approve(&mut d, &id, &h, &r)), "The files are not the ones you looked at. Check them and look again.");
    let later = sha(&d);
    assert!(no(sites::approve(&mut d, &id, &later, &r)).starts_with("Check these files first."));
    // The page itself offers the approval only after the check, and the press approves what it showed.
    d.touched();
    let mut g = Glass::new();
    g.press("web", &mut d, "Open Night mall");
    let t = words(&g.draw("web", Some(&mut d), vec![]));
    assert!(t.contains("The files changed since they were checked.") && !t.contains("Approve Night mall as these files"));
    assert!(t.contains("This edition makes no pictures of pages") && !t.contains("Draw Night mall"));
    g.press("web", &mut d, "Check the pages of Night mall");
    g.press("web", &mut d, "Approve Night mall as these files");
    assert_eq!(g.say, "Approved, for exactly these files. Nothing was published or copied.");
    let r = rev(&d);
    let own = d.root.join("copy").display().to_string();
    assert_eq!(no(sites::copy(&mut d, &id, &own, &r)), "Choose a folder outside this app’s own folder.");
    assert!(sites::copy(&mut d, &id, &room.at("out"), &r).unwrap().ends_with("matches the approved files. Nothing was uploaded."));
    assert_eq!(std::fs::read(room.0.join("out/index.html")).unwrap(), std::fs::read(&page).unwrap());
    assert!(no(sites::copy(&mut d, &id, &room.at("out"), &r)).contains("is not empty"));
    std::fs::write(&page, was).unwrap();
    g.press("web", &mut d, "Read the files again");
    let t = words(&g.draw("web", Some(&mut d), vec![]));
    assert!(t.contains("so these files are not approved") && !t.contains("Copy Night mall to a folder"));
    assert!(no(sites::copy(&mut d, &id, &room.at("two"), &r)).starts_with("The files changed after the approval."));
    let r = rev(&d);
    sites::send_back(&mut d, &id, None, &r).unwrap();
    let r = rev(&d);
    assert_eq!(sites::remove(&mut d, &id, "site", &r).unwrap(), "Record removed. The files in site/ were left where they are.");
    assert!(page.is_file());
}

#[test]
fn a_text_is_approved_as_it_is_worded_and_a_new_one_ends_it() {
    let mut d = new();
    let p = project(&mut d);
    let (id, said) = studio::create(&mut d, &json!({ "projectId": p, "kind": "subtitles", "name": "Lamps", "brief": "" })).unwrap();
    assert_eq!(said, "Started “Lamps”, a draft.");
    let rev = |d: &Desk| item(d, &id)["revision"].clone();
    let r = rev(&d);
    assert_eq!(studio::change(&mut d, &id, &json!({ "body": "1\n00:00:01,000 --> 00:00:03,000\nGood night.\n" }), &r).unwrap(), "Saved.");
    d.touched();
    let mut g = Glass::new();
    g.press("studio", &mut d, "Open Lamps");
    g.press("studio", &mut d, "Send Lamps for review");
    assert_eq!(g.say, "In review, for the text as it is now.");
    // Reworded by someone else after the page was drawn: what was on the screen is not approved.
    let (sha, r) = (item(&d, &id)["sha"].clone(), rev(&d));
    studio::change(&mut d, &id, &json!({ "body": "1\n00:00:01,000 --> 00:00:03,000\nGood morning.\n" }), &r).unwrap();
    assert_eq!(no(studio::approve(&mut d, &id, &sha, false, &r)), "This changed since you opened it. Reload and try again.");
    let r = rev(&d);
    let sha = item(&d, &id)["sha"].clone();
    studio::submit(&mut d, &id, &sha, 0, &r).unwrap();
    d.touched();
    g.press("studio", &mut d, "Approve Lamps as this text");
    assert_eq!(g.say, "Approved, for exactly this text. Nothing was published.");
    let r = rev(&d);
    assert_eq!(studio::change(&mut d, &id, &json!({ "body": "Lights." }), &r).unwrap(), "Saved. It is a draft again: the approval was for the earlier text.");
    let (sha, r) = (item(&d, &id)["sha"].clone(), rev(&d));
    assert!(no(studio::submit(&mut d, &id, &sha, 0, &r)).contains("line"), "subtitles without times are refused");
}
#[test]
fn a_file_is_brought_in_on_a_thread_approved_and_carried_by_a_piece() {
    let (mut d, room) = (new(), Room::new());
    let p = project(&mut d);
    std::fs::write(room.at("atrium.png"), png(7)).unwrap();
    let (id, _) = studio::create(&mut d, &json!({ "projectId": p, "kind": "image", "name": "Atrium", "brief": "" })).unwrap();
    let rev = |d: &Desk| item(d, &id)["revision"].clone();
    let r = rev(&d);
    assert_eq!(no(studio::bring(&mut d, &id, "atrium.png", &r)), "Type the whole path of the file, from the top folder down to its name.");
    assert!(studio::bring(&mut d, &id, &room.at("atrium.png"), &r).unwrap().starts_with("Bringing the file in."));
    assert_eq!(no(studio::bring(&mut d, &id, &room.at("atrium.png"), &r)), "That is being asked already. Wait for its answer.");
    assert_eq!(tended(&mut d, "media").unwrap(), "Registered as version 1.");
    assert!(room.0.join("atrium.png").is_file(), "the file that was picked stays where it is");
    let kept = d.harness().project(&p).unwrap().workspace.join("media/atrium.png");
    let (sha, r) = (item(&d, &id)["sha"].clone(), rev(&d));
    studio::submit(&mut d, &id, &sha, 1, &r).unwrap();
    assert_eq!(tended(&mut d, "media").unwrap(), "In review, for version 1 as it is now.");
    // Other contents of the same size and date: only reading it whole tells, and the approval does.
    let time = std::fs::metadata(&kept).unwrap().modified().unwrap();
    std::fs::write(&kept, png(8)).unwrap();
    std::fs::File::options().append(true).open(&kept).unwrap().set_modified(time).unwrap();
    let r = rev(&d);
    studio::approve(&mut d, &id, &sha, true, &r).unwrap();
    assert!(no(tended(&mut d, "media")).contains("no longer what was registered as version 1"));
    std::fs::write(&kept, png(7)).unwrap();
    let asset = s(&item(&d, &id)["assets"][0], "id").to_owned();
    studio::verify(&mut d, &asset).unwrap();
    assert!(tended(&mut d, "media").unwrap().ends_with("holds exactly what was registered as version 1."));
    let r = rev(&d);
    studio::approve(&mut d, &id, &sha, true, &r).unwrap();
    assert_eq!(tended(&mut d, "media").unwrap(), "Approved, for exactly this file: it was read whole just now. Nothing was published.");
    // A piece of a campaign carries it, and is recorded only while the file is still the approved one.
    let (c, _) = campaigns::create(&mut d, &json!({ "projectId": p, "name": "Winter" })).unwrap();
    campaigns::add_piece(&mut d, &c, &json!({ "kind": "post", "title": "Lamps out", "body": "At nine." })).unwrap();
    d.touched();
    let mut g = Glass::new();
    g.press("campaigns", &mut d, "Open Winter");
    g.press("campaigns", &mut d, "Attach the picked file to Lamps out");
    assert_eq!(tended(&mut d, "media").unwrap(), "Attached, version 1: it was read whole just now.");
    let piece = s(&list(&d.harness().campaign(&c.as_str().into()).unwrap(), "list")[0], "id").to_owned();
    let rev = |d: &Desk| d.harness().piece(&piece.as_str().into()).unwrap()["revision"].clone();
    let r = rev(&d); campaigns::submit(&mut d, &piece, &r).unwrap();
    let r = rev(&d); campaigns::approve(&mut d, &piece, &r).unwrap();
    std::fs::write(&kept, png(9)).unwrap();
    let r = rev(&d);
    campaigns::published(&mut d, &piece, "", &r).unwrap();
    assert!(no(tended(&mut d, "media")).contains("no longer what was registered"));
    std::fs::write(&kept, png(7)).unwrap();
    d.touched();
    g.press("campaigns", &mut d, "Record Lamps out as published by me");
    assert_eq!(tended(&mut d, "media").unwrap(), "Recorded as published by you. The app published nothing. Each attached file was read again and is the approved one.");
    let t = words(&g.draw("campaigns", Some(&mut d), vec![]));
    assert!(t.contains("File 1: Atrium · Image · version 1 · PNG image · media/atrium.png · approved") && !t.contains("Detach file 1"), "{t}");
}
