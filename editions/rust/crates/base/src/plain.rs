//! Reading a folder nobody vouches for, as src/harness/tools.js does: no link is followed, nothing
//! that is no ordinary file is waited on, and names come in the order people read them.
use crate::{fail, Fail, Res};
use std::cmp::Ordering;
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::Path;

/// A file system failure in the words Node uses, since an agent is told them.
pub fn told(e: &std::io::Error, call: &str, path: &Path) -> Fail {
    let (code, why) = match e.kind() {
        ErrorKind::NotFound => ("ENOENT", "no such file or directory"), ErrorKind::PermissionDenied => ("EACCES", "permission denied"), ErrorKind::NotADirectory => ("ENOTDIR", "not a directory"),
        ErrorKind::IsADirectory => ("EISDIR", "illegal operation on a directory"), ErrorKind::AlreadyExists => ("EEXIST", "file already exists"), ErrorKind::StorageFull => ("ENOSPC", "no space left on device"),
        ErrorKind::InvalidFilename => ("ENAMETOOLONG", "name too long"), ErrorKind::ReadOnlyFilesystem => ("EROFS", "read-only file system"), _ => return Fail(format!("{e}, {call} '{}'", path.display())),
    };
    Fail(format!("{code}: {why}, {call} '{}'", path.display()))
}

// A link put in place after the check is refused by the open itself, and a named pipe or a device
// must not hang the harness. The standard library names neither flag, so their values are here; on
// a platform that is not listed the checks before and after the open still hold.
#[cfg(all(target_os = "linux", any(target_arch = "x86", target_arch = "x86_64")))]
const OPEN_FLAGS: i32 = 0o400000 | 0o4000;
#[cfg(all(target_os = "linux", any(target_arch = "aarch64", target_arch = "arm")))]
const OPEN_FLAGS: i32 = 0o100000 | 0o4000;
#[cfg(target_os = "macos")]
const OPEN_FLAGS: i32 = 0x100 | 0x4;
#[cfg(all(unix, not(target_os = "macos"), not(all(target_os = "linux", any(target_arch = "x86", target_arch = "x86_64", target_arch = "aarch64", target_arch = "arm")))))]
const OPEN_FLAGS: i32 = 0;
pub fn try_open(options: &mut fs::OpenOptions, file: &Path) -> std::io::Result<fs::File> {
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::custom_flags(options, OPEN_FLAGS);
    options.open(file)
}
pub fn open(options: &mut fs::OpenOptions, file: &Path) -> Res<fs::File> { try_open(options, file).map_err(|e| told(&e, "open", file)) }
/// `cut`: the file goes on after `max` bytes. `size` is that of the whole file.
pub struct Text { pub text: String, pub cut: bool, pub size: u64 }
pub fn read_text(file: &Path, max: u64) -> Res<Text> {
    let f = open(fs::OpenOptions::new().read(true), file)?;
    let m = f.metadata()?;
    if !m.is_file() { fail!("That is not a file."); }
    let mut bytes = Vec::new();
    f.take(m.len().min(max)).read_to_end(&mut bytes)?;
    if bytes.contains(&0) { fail!("That file is not text."); }
    Ok(Text { text: String::from_utf8_lossy(&bytes).into_owned(), cut: m.len() > max, size: m.len() })
}

/// `a.localeCompare(b)` for file names: marks, then digits, then letters whatever their case or
/// accent, which decide only between names that are otherwise the same.
pub fn by_name(a: &str, b: &str) -> Ordering {
    const MARKS: &str = "_-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789abcdefghijklmnopqrstuvwxyz";
    const PLAIN: &str = "aaaaaa?ceeeeiiii?nooooo??uuuuy??aaaaaa?ceeeeiiii?nooooo??uuuuy?y";
    let key = |s: &str| {
        let (mut first, mut second, mut third) = (Vec::new(), Vec::new(), Vec::new());
        for c in s.chars() {
            let base = match c { '\u{c0}'..='\u{ff}' => PLAIN.chars().nth(c as usize - 0xc0).filter(|b| *b != '?').unwrap_or(c), c => c };
            let low = base.to_lowercase().next().unwrap_or(base);
            first.push(if low.is_whitespace() { 0 } else { MARKS.find(low).map_or(1000 + low as usize, |i| i + 1) });
            second.push(if base == c { 0 } else { c.to_lowercase().next().unwrap_or(c) as usize });
            third.push(c.is_uppercase());
        }
        (first, second, third)
    };
    key(a).cmp(&key(b))
}
/// At most `most` entries of a folder, by name: a disk lists them in an order of its own, and the same
/// folder should always read the same.
pub fn in_order(dir: fs::ReadDir, most: usize) -> std::io::Result<Vec<fs::DirEntry>> {
    let mut all = dir.take(most).collect::<std::io::Result<Vec<_>>>()?;
    all.sort_by_cached_key(|e| e.file_name().to_string_lossy().encode_utf16().collect::<Vec<_>>());
    Ok(all)
}
pub fn listed(dir: &Path) -> Res<Vec<(String, fs::FileType)>> {
    let mut out = Vec::new();
    for e in fs::read_dir(dir).map_err(|e| told(&e, "scandir", dir))? { let e = e?; out.push((e.file_name().to_string_lossy().into_owned(), e.file_type()?)); }
    out.sort_by(|a, b| by_name(&a.0, &b.0));
    Ok(out)
}
