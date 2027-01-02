//! The smallest files that begin as each kind does (scripts/rust-cases/lib/media-samples.mjs).
use liminal_base::{Res, Value};
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};

pub fn bytes(kind: &str) -> Vec<u8> {
    match kind {
        "png" => b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec(), "jpeg" => b"\xff\xd8\xff\xe0\0\x10JFIF".to_vec(), "gif" => b"GIF89a".to_vec(), "mp4" => b"\0\0\0\x14ftypmp42\0\0\0\0isom".to_vec(),
        "webm" => b"\x1a\x45\xdf\xa3\x87\x42\x82\x84webm".to_vec(), "mp3" => b"\xff\xfb\x90\x64\0\0\0\0".to_vec(), "wav" => b"RIFF\x24\0\0\0WAVEfmt ".to_vec(), "pdf" => b"%PDF-1.7".to_vec(), "m4a" => b"\0\0\0\x10ftypM4A \0\0\0\0".to_vec(),
        other => other.into(),
    }
}
/// `[rel, kind, salt, seconds, times]`, with a time of its own, so that no two runs differ.
pub fn put(root: &Path, a: &[Value]) -> Res<()> {
    let n = |i: usize, or: u64| a.get(i).and_then(Value::as_u64).unwrap_or(or);
    let file = a[0].as_str().expect("rel").split('/').fold(root.to_path_buf(), |p, x| p.join(x));
    std::fs::create_dir_all(file.parent().expect("folder"))?;
    let mut data = bytes(a[1].as_str().expect("kind"));
    data.extend(a.get(2).and_then(Value::as_str).unwrap_or("").repeat(n(4, 1) as usize).bytes());
    std::fs::write(&file, data)?;
    std::fs::OpenOptions::new().write(true).open(&file)?.set_modified(UNIX_EPOCH + Duration::from_secs(1_700_000_000 + n(3, 0)))?;
    Ok(())
}
