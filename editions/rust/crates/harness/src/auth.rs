//! The secrets a world's folder holds: 256 random bits each, in a file only the owner can read. No
//! secret goes into a database, event or log. Rust counterpart of `src/harness/auth.js`.
use liminal_base::{fail, files, ids, js, Res};
use std::io::Write;
use std::path::{Path, PathBuf};

pub const TOKEN_FILE: &str = "harness-token";
/// The API's token, the read-only observer's and the one the worker links are made from.
const KEPT: [&str; 3] = [TOKEN_FILE, "observer-token", "worker-secret"];

pub(crate) fn hex64(t: &str) -> bool { t.len() == 64 && t.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) }
pub fn read_token(file: &Path) -> Res<String> {
    let at = file.display();
    let info = std::fs::symlink_metadata(file)?;
    if !info.is_file() { fail!("{at} is not a regular file. Delete it and start the harness again to make a new token."); }
    #[cfg(unix)]
    if std::os::unix::fs::PermissionsExt::mode(&info.permissions()) & 0o077 != 0 { fail!("{at} can be read by other users. Run: chmod 600 \"{at}\""); }
    match files::read_text(file, 1024)?.map(|t| js::trim(&t).to_owned()) { Some(t) if hex64(&t) => Ok(t), _ => fail!("{at} does not hold a valid token. Delete it and start the harness again to make a new one.") }
}
/// The folder's token, made the first time.
pub fn ensure_token(folder: &Path, name: &str) -> Res<(PathBuf, String)> {
    let file = folder.join(name);
    let mut new = std::fs::OpenOptions::new();
    new.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut new, 0o600);
    match new.open(&file) { Ok(mut f) => f.write_all(format!("{}\n", ids::hex(32)).as_bytes())?, Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {} Err(e) => return Err(e.into()) }
    let token = read_token(&file)?;
    Ok((file, token))
}
/// The secrets the folder holds now, for whoever has to know one again in what came from outside. One
/// that is not there or cannot be read is left out.
pub(crate) fn kept_tokens(folder: &Path) -> Vec<String> { KEPT.iter().filter_map(|n| read_token(&folder.join(n)).ok()).collect() }
/// Whether two texts are the same, in a time that says nothing about where they differ.
pub(crate) fn same(a: &str, b: &str) -> bool { js::sha256(a).bytes().zip(js::sha256(b).bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0 }
/// Checks an Authorization header against the token.
pub fn authorized(header: Option<&str>, token: &str) -> bool { header.and_then(|h| h.strip_prefix("Bearer ")).is_some_and(|t| hex64(t) && same(t, token)) }
