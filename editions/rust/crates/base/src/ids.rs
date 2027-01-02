//! Version 4 ids. A recorded case counts them up instead, so ids and the digests over them repeat.
use std::cell::Cell;
thread_local! { static COUNTED: Cell<Option<u64>> = const { Cell::new(None) }; static DRAWN: Cell<u64> = const { Cell::new(0) }; }

pub fn uuid() -> String {
    match COUNTED.get() {
        Some(n) => { COUNTED.set(Some(n + 1)); format!("00000000-0000-4000-8000-{:012x}", n + 1) }
        None => uuid::Uuid::new_v4().to_string(),
    }
}
/// `randomBytes(n).toString('hex')`, for short names. Counted apart from the ids in a recorded case.
pub fn hex(n: usize) -> String {
    if COUNTED.get().is_some() { DRAWN.set(DRAWN.get() + 1); return format!("{:0w$x}", DRAWN.get(), w = 2 * n); }
    // The first six bytes of a version 4 id are all random.
    let mut out: String = (0..n.div_ceil(6)).map(|_| uuid::Uuid::new_v4().simple().to_string()[..12].to_owned()).collect();
    out.truncate(2 * n);
    out
}
/// `randomBytes(N)`, good enough for keys: each byte is one of the random ones of a version 4 id.
pub fn bytes<const N: usize>() -> [u8; N] {
    let text = hex(N);
    std::array::from_fn(|i| u8::from_str_radix(&text[2 * i..2 * i + 2], 16).expect("hex digits"))
}
/// Lower-case hexadecimal in groups of 8-4-4-4-12, whatever its version.
pub fn is_uuid(id: &str) -> bool {
    id.len() == 36 && id.bytes().enumerate().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == b'-' } else { c.is_ascii_digit() || (b'a'..=b'f').contains(&c) })
}
/// Ids on this thread count from 1 until `random()` is called. For replaying recorded cases only.
pub fn counted() { COUNTED.set(Some(0)); DRAWN.set(0); }
pub fn random() { COUNTED.set(None); }
