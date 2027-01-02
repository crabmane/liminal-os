//! The connection log (src/core/net-log.js), kept in liminal-base, and how the runtime's own requests end in it.
use crate::http::{Answer, Miss};
pub use liminal_base::net_log::{outcome, record, to, Address, Ended, NetLog, BY, FILE, MAX_FILE, OLDER, RESULT, WHY};

/// Only the host and port ever leave this function, whatever address it is handed.
pub fn target(to: &str) -> String { liminal_base::net_log::target(&to.into()) }
pub(crate) fn sent<'a>(to: &str, why: &str, by: &str, send: impl FnOnce() -> Result<Answer<'a>, Miss>) -> Result<Answer<'a>, Miss> {
    liminal_base::net_log::sent(to, why, by, send, |got| match got {
        Ok(a) => Ended::Answer(a.status, a.length),
        // As the original has it: a time limit and a stop have no code of their own there.
        Err(e) => Ended::Failed(match e { Miss::Failed(c) => (*c).into(), _ => "ERROR".into() }),
    })
}
