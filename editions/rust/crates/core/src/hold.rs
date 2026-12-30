//! Why agents are held, in one set of words for every screen (src/core/hold.mjs). Safe mode holds them
//! for this run, while Stop All is a saved choice that outlasts a restart, so neither is ever said for
//! the other.

/// `kind` is nothing when agents are not held.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Hold { pub kind: Option<&'static str>, pub words: &'static str }
pub fn hold_of(safe: bool, stopped: bool) -> Hold {
    match (safe, stopped) {
        (true, true) => Hold { kind: Some("safe"), words: "Safe mode holds agents until the app is restarted. Dispatch is also stopped, so resume it after the restart." },
        (true, false) => Hold { kind: Some("safe"), words: "Safe mode holds agents until the app is restarted." },
        (false, true) => Hold { kind: Some("stopped"), words: "Dispatch is stopped, so agents wait until you resume it." },
        (false, false) => Hold { kind: None, words: "" },
    }
}
