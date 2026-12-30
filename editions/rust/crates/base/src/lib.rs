//! Shared ground for the native edition: plain-sentence errors, JSON exactly as the JavaScript
//! editions write it, private files, SQLite access and the clock. Nothing here knows about malls.
#![forbid(unsafe_code)]
pub mod clock;
pub mod db;
pub mod files;
pub mod ids;
pub mod js;
pub mod net_log;
pub mod pattern;
pub mod plain;
#[cfg(any(test, feature = "replay"))]
pub mod replay;
pub mod secrets;
pub mod unicode;
pub mod unseen;

pub use clock::Clock;
pub use db::Db;
pub use serde_json::{json, Map, Value};

/// A refusal or failure. The text is a plain sentence, the same one the other editions show.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fail(pub String);
pub type Res<T> = Result<T, Fail>;

impl Fail {
    pub fn new(text: impl Into<String>) -> Self { Self(text.into()) }
}
impl std::fmt::Display for Fail {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str(&self.0) }
}
impl std::error::Error for Fail {}
impl From<rusqlite::Error> for Fail {
    fn from(e: rusqlite::Error) -> Self {
        match e {
            rusqlite::Error::SqliteFailure(_, Some(text)) => Self(text),
            other => Self(other.to_string()),
        }
    }
}
impl From<std::io::Error> for Fail { fn from(e: std::io::Error) -> Self { Self(e.to_string()) } }
impl From<serde_json::Error> for Fail { fn from(e: serde_json::Error) -> Self { Self(e.to_string()) } }

/// `fail!("...")` returns early with a plain sentence.
#[macro_export]
macro_rules! fail { ($($t:tt)*) => { return Err($crate::Fail(format!($($t)*))) } }
