//! Version 4 ids. A recorded case counts them up instead, so ids and the digests over them repeat.
use std::cell::Cell;
thread_local! { static COUNTED: Cell<Option<u64>> = const { Cell::new(None) }; }

pub fn uuid() -> String {
    match COUNTED.get() {
        Some(n) => { COUNTED.set(Some(n + 1)); format!("00000000-0000-4000-8000-{:012x}", n + 1) }
        None => uuid::Uuid::new_v4().to_string(),
    }
}
/// Lower-case hexadecimal in groups of 8-4-4-4-12, whatever its version.
pub fn is_uuid(id: &str) -> bool {
    id.len() == 36 && id.bytes().enumerate().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == b'-' } else { c.is_ascii_digit() || (b'a'..=b'f').contains(&c) })
}
/// Ids on this thread count from 1 until `random()` is called. For replaying recorded cases only.
pub fn counted() { COUNTED.set(Some(0)); }
pub fn random() { COUNTED.set(None); }
