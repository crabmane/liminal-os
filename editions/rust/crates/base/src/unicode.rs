//! JavaScript's `normalize()`: the one spelling of a text whose accents, wide and joined letters can be
//! written in several ways.
use icu_normalizer::{ComposingNormalizerBorrowed, DecomposingNormalizerBorrowed};

pub fn nfc(s: &str) -> String { ComposingNormalizerBorrowed::new_nfc().normalize(s).into_owned() }
pub fn nfkc(s: &str) -> String { ComposingNormalizerBorrowed::new_nfkc().normalize(s).into_owned() }
pub fn nfkd(s: &str) -> String { DecomposingNormalizerBorrowed::new_nfkd().normalize(s).into_owned() }
