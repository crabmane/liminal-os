//! JavaScript's `normalize()`: the one spelling of a text whose accents, wide and joined letters can be
//! written in several ways.
use icu_normalizer::{ComposingNormalizerBorrowed, DecomposingNormalizerBorrowed};

pub fn nfc(s: &str) -> String { ComposingNormalizerBorrowed::new_nfc().normalize(s).into_owned() }
pub fn nfkc(s: &str) -> String { ComposingNormalizerBorrowed::new_nfkc().normalize(s).into_owned() }
pub fn nfkd(s: &str) -> String { DecomposingNormalizerBorrowed::new_nfkd().normalize(s).into_owned() }
/// A text as it is searched: accents and joined letters taken apart, marks left out, in small letters. A
/// mark is a character that combines with the one before it; the few that Unicode gives no such number stay.
pub fn bare(s: &str) -> String {
    let marks = icu_normalizer::properties::CanonicalCombiningClassMapBorrowed::new();
    nfkd(s).chars().filter(|c| marks.get_u8(*c) == 0).collect::<String>().to_lowercase()
}
