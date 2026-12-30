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
}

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
