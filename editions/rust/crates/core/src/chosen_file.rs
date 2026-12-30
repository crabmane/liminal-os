//! Reads a file the owner chose in a system dialog (src/core/chosen-file.js). The file is opened once
//! and everything is asked of that open handle: whether it is a regular file, how large it is, and its
//! bytes, never more than `limit`. A file that is swapped or grows between the dialog and the read
//! cannot get past the limit that way.
use std::fs;
use std::io::Read;
use std::path::Path;

// Opened without waiting: a named pipe with nobody writing to it would otherwise hold the app at this
// line for good. It then fails the regular-file check like any other non-file.
#[cfg(any(target_os = "linux", target_os = "android"))]
const NO_WAIT: i32 = 0o4000;
#[cfg(target_vendor = "apple")]
const NO_WAIT: i32 = 0x4;
#[cfg(all(unix, not(any(target_os = "linux", target_os = "android", target_vendor = "apple"))))]
const NO_WAIT: i32 = 0;

/// The bytes, or nothing when it is no regular file (a folder, a device, a named pipe), is larger than
/// the limit, or cannot be opened.
pub fn read_chosen(file: &Path, limit: u64) -> Option<Vec<u8>> { read_after(file, limit, || ()) }
fn read_after(file: &Path, limit: u64, after_open: impl FnOnce()) -> Option<Vec<u8>> {
    let mut how = fs::OpenOptions::new();
    how.read(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::custom_flags(&mut how, NO_WAIT);
    let open = how.open(file).ok()?;
    let m = open.metadata().ok()?;
    if !m.is_file() || m.len() > limit { return None; }
    after_open(); // tests only: what another program might do to the file meanwhile
    let mut bytes = Vec::new();
    open.take(limit.saturating_add(1)).read_to_end(&mut bytes).ok()?;
    (bytes.len() as u64 <= limit).then_some(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_file_that_grows_after_it_was_opened_is_read_no_further_than_the_limit() {
        let dir = std::env::temp_dir().join(format!("liminal-chosen-{}", liminal_base::ids::uuid()));
        fs::create_dir(&dir).expect("temp folder");
        let file = dir.join("growing.bin");
        fs::write(&file, vec![1; 900]).expect("write");
        assert_eq!(read_after(&file, 1000, || fs::write(&file, vec![2; 5900]).expect("grow")), None);
        fs::remove_dir_all(&dir).expect("remove");
    }
}
