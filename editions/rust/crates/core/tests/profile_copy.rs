//! Profile copy tests use only disposable synthetic files, never a real profile.
use liminal_core::reading::copy;
use std::{fs, path::PathBuf};
struct Room(PathBuf);
impl Room {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!("liminal-copy-test-{}", liminal_base::ids::uuid()));
        fs::create_dir(&dir).unwrap(); Self(dir)
    }
}
impl Drop for Room { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
#[test]
fn a_copy_keeps_the_fixed_stores_and_wal_but_not_unlisted_files() {
    let room = Room::new();
    let from = room.0.join("source");
    let to = room.0.join("copy");
    fs::create_dir_all(from.join("harness")).unwrap();
    fs::create_dir_all(from.join(".multiverse/empty-world")).unwrap();
    for (name, data) in [("mall.db", "sample"), ("mall.db-wal", "journal"), ("harness/harness.db", "fixture"), ("station.json", "{}"), ("elsewhere.txt", "excluded")] {
        fs::write(from.join(name), data).unwrap();
    }
    copy(&from, &to).unwrap();
    for name in ["mall.db", "mall.db-wal", "harness/harness.db", "station.json"] {
        assert_eq!(fs::read(from.join(name)).unwrap(), fs::read(to.join(name)).unwrap());
    }
    assert!(to.join(".multiverse/empty-world").is_dir());
    assert!(!to.join("elsewhere.txt").exists());
    assert_eq!(fs::read_to_string(from.join("elsewhere.txt")).unwrap(), "excluded");
    assert!(copy(&from, &from.join("nested")).is_err());
    assert!(!from.join("nested").exists());
}
#[cfg(unix)]
#[test]
fn linked_source_ancestor_and_linked_destination_are_refused() {
    use std::os::unix::fs::symlink;
    let room = Room::new();
    let from = room.0.join("source");
    let outside = room.0.join("outside");
    let to = room.0.join("copy");
    fs::create_dir(&from).unwrap();
    fs::create_dir(&outside).unwrap();
    fs::write(from.join("mall.db"), "fixture").unwrap();
    fs::write(outside.join("harness.db"), "outside-sentinel").unwrap();
    symlink(&outside, from.join("harness")).unwrap();
    assert!(copy(&from, &to).is_err());
    assert!(!to.exists(), "preflight refuses before writing");
    fs::remove_file(from.join("harness")).unwrap();
    symlink(&outside, &to).unwrap();
    assert!(copy(&from, &to).is_err());
    assert_eq!(fs::read_to_string(outside.join("harness.db")).unwrap(), "outside-sentinel");
    assert!(!outside.join("mall.db").exists());
}
#[cfg(unix)]
#[test]
fn hardlinked_database_and_nested_world_ancestor_are_refused_before_copy() {
    use std::os::unix::fs::symlink;
    let room = Room::new();
    let from = room.0.join("source");
    let outside = room.0.join("outside");
    let to = room.0.join("copy");
    fs::create_dir_all(from.join(".multiverse/world")).unwrap();
    fs::create_dir(&outside).unwrap();
    fs::write(from.join("mall.db"), "fixture").unwrap();
    fs::write(outside.join("harness.db"), "outside-sentinel").unwrap();
    fs::hard_link(outside.join("harness.db"), from.join("staff.db")).unwrap();
    assert!(copy(&from, &to).is_err());
    assert!(!to.exists());
    fs::remove_file(from.join("staff.db")).unwrap();
    symlink(&outside, from.join(".multiverse/world/harness")).unwrap();
    assert!(copy(&from, &to).is_err());
    assert!(!to.exists());
    assert_eq!(fs::read_to_string(outside.join("harness.db")).unwrap(), "outside-sentinel");
}

#[cfg(windows)]
#[test]
fn windows_hardlinked_store_is_refused_before_destination_creation() {
    let room = Room::new();
    let from = room.0.join("source");
    let to = room.0.join("copy");
    fs::create_dir(&from).unwrap();
    let outside = room.0.join("outside.db");
    fs::write(from.join("mall.db"), "fixture").unwrap();
    fs::write(&outside, "outside-sentinel").unwrap();
    fs::hard_link(&outside, from.join("staff.db")).unwrap();
    assert!(copy(&from, &to).is_err());
    assert!(!to.exists());
    assert_eq!(fs::read_to_string(&outside).unwrap(), "outside-sentinel");
    fs::remove_file(from.join("staff.db")).unwrap();
    copy(&from, &to).unwrap();
    assert_eq!(fs::read_to_string(to.join("mall.db")).unwrap(), "fixture");
    assert!(!to.join("staff.db").exists());
}
