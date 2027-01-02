//! Native filesystem path refusals must not depend on what a child lookup of a regular file reports.
use liminal_harness::tools;
use std::fs;
use std::path::PathBuf;
struct Room(PathBuf);
impl Room {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("liminal-path-test-{}", liminal_base::ids::uuid()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Room { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
#[test]
fn a_regular_file_cannot_be_an_intermediate_directory() {
    let room = Room::new();
    let root = liminal_base::files::real(&room.0).unwrap();
    let taken = root.join("taken");
    fs::write(&taken, "untouched").unwrap();
    let child = taken.join("in");
    let expected = format!("ENOTDIR: not a directory, lstat '{}'", child.display());
    for rel in ["taken/in", "taken/in/deeper"] {
        assert_eq!(tools::inside(&root, rel).unwrap_err().0, expected);
        assert!(tools::file_state(rel, &root).is_none());
    }
    assert_eq!(fs::read_to_string(&taken).unwrap(), "untouched");
    assert_eq!(tools::inside(&root, "taken").unwrap().0, taken);
    assert_eq!(tools::inside(&root, "missing/in").unwrap().0, root.join("missing/in"));
    fs::create_dir(root.join("folder")).unwrap();
    assert_eq!(tools::inside(&root, "folder/in").unwrap().0, root.join("folder/in"));
}
