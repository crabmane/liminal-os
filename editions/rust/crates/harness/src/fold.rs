//! The same letters in any case, for a search and for telling whether an address is already on file.
//! Rust counterpart of `String(s).normalize('NFKC').toLowerCase()`, which the original uses.
use liminal_base::unicode::nfkc;

pub(crate) fn fold(s: &str) -> String { if s.is_ascii() { s.to_ascii_lowercase() } else { nfkc(s).to_lowercase() } }

#[cfg(test)]
#[test] fn letters_fold_as_in_the_original() {
    for (from, to) in [("Ö", "ö"), ("O\u{308}", "ö"), ("ê\u{323}", "ệ"), ("E\u{302}\u{323}\u{301}", "ệ\u{301}"), ("ＡＢＣ\u{3000}９", "abc 9"), ("ﬁn ½ №™", "fin 1⁄2 notm"), ("Ångström", "ångström"), ("İ", "i\u{307}"), ("ΆΣ", "άς"), ("ЙЁ", "йё"), ("x\u{301}\u{301}", "x\u{301}\u{301}"), ("\u{301}a", "\u{301}a"), ("o\u{31b}\u{301}", "ớ"), ("a|b", "a|b"), ("ǆ Ǻ", "dž ǻ")] { assert_eq!(fold(from), to, "{from}"); }
}
