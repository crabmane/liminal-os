//! reply_wait.gd: how long one approved model request may wait for its reply. The first is what every
//! request had before there was a choice; it is never written down. It is how long this app waits, it is
//! not sent, and so it is not part of the approved request.
use liminal_base::Value;

pub const SECONDS: [i64; 4] = [120, 300, 600, 1800];
pub const DEFAULT: i64 = 120;
pub const REFUSED: &str = "The reply time limit must be 2, 5, 10 or 30 minutes. No request was sent.";
pub fn allowed(seconds: Option<&Value>) -> bool { seconds.and_then(Value::as_f64).is_some_and(|s| SECONDS.iter().any(|a| *a as f64 == s)) }
pub fn minutes(seconds: i64) -> i64 { seconds / 60 }
pub fn choice(seconds: i64) -> String { format!("Wait up to {} minutes for the reply", minutes(seconds)) }
