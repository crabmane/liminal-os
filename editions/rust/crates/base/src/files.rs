//! Private files: nothing is read through a link, and nothing large is read by accident.
use crate::{fail, Fail, Res};
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

#[cfg(unix)]
pub fn links(m: &fs::Metadata) -> u64 { std::os::unix::fs::MetadataExt::nlink(m) }
/// Windows does not report the link count through the standard library; links there need a
/// deliberate `mklink /H`, and the redirect checks below still apply.
#[cfg(not(unix))]
pub fn links(_: &fs::Metadata) -> u64 { 1 }

/// `fs.realpathSync`, without the `\\?\` prefix Windows adds.
pub fn real(p: &Path) -> std::io::Result<PathBuf> {
    let p = fs::canonicalize(p)?;
    Ok(match p.to_str().and_then(|s| s.strip_prefix(r"\\?\")) { Some(s) if !s.starts_with("UNC") => PathBuf::from(s), _ => p })
}
pub fn missing(e: &std::io::Error) -> bool { e.kind() == ErrorKind::NotFound }

/// Reads at most `max` bytes of UTF-8 from a regular file. A byte order mark is left out.
pub fn read_text(file: &Path, max: u64) -> Res<Option<String>> {
    let mut bytes = Vec::new();
    fs::File::open(file)?.take(max + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > max { return Ok(None); }
    let text = String::from_utf8(bytes).map_err(|_| Fail::new("The encoded data was not valid for encoding utf-8"))?;
    Ok(Some(text.strip_prefix('\u{feff}').map(str::to_owned).unwrap_or(text)))
}
/// `readFileSync(file, 'utf8')`: a byte order mark stays, and what is not UTF-8 is marked as such.
pub fn read_lossy(file: &Path) -> std::io::Result<String> { Ok(String::from_utf8_lossy(&fs::read(file)?).into_owned()) }
/// Creates a file that must not exist yet.
pub fn create_new(file: &Path, text: &str) -> Res<()> {
    fs::OpenOptions::new().write(true).create_new(true).open(file)?.write_all(text.as_bytes())?;
    Ok(())
}
/// Creates an empty file that only its owner can read, and that must not exist yet.
pub fn create_private(file: &Path) -> Res<()> {
    let mut how = fs::OpenOptions::new();
    #[cfg(unix)] std::os::unix::fs::OpenOptionsExt::mode(&mut how, 0o600);
    how.write(true).create_new(true).open(file)?;
    Ok(())
}
#[cfg(unix)]
pub fn make_private_dir(dir: &Path) -> std::io::Result<()> { use std::os::unix::fs::DirBuilderExt; fs::DirBuilder::new().mode(0o700).create(dir) }
#[cfg(not(unix))]
pub fn make_private_dir(dir: &Path) -> std::io::Result<()> { fs::create_dir(dir) }

/// Replaces a file in one step: the old one stays whole until the new one is safely on disk.
pub fn replace(file: &Path, text: &str) -> Res<()> {
    let Some(dir) = file.parent() else { fail!("That file has no folder.") };
    let temp = dir.join(format!(".write-{}", crate::ids::uuid()));
    let write = || -> Res<()> {
        let mut o = fs::OpenOptions::new();
        o.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
        let mut f = o.open(&temp)?;
        f.write_all(text.as_bytes())?;
        f.sync_all()?;
        drop(f);
        Ok(fs::rename(&temp, file)?)
    };
    let made = write();
    match fs::remove_file(&temp) { Err(e) if !missing(&e) => made.and(Err(e.into())), _ => made }
}
