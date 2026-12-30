//! One Closing Shift on a sample without a window, for trying a build, ported from src/core/rehearse.js. The
//! original also makes a folder of its own when it is given none; here whoever starts it names one.
use crate::mall::Mall;
use liminal_base::{js, json, Clock, Res, Value};
use std::path::Path;

/// The receipt of the first sample of this profile, worked now when there is none. True beside it when it is
/// ready for review; a command that prints this fails otherwise.
pub fn rehearse(profile: &Path, clock: Clock) -> Res<(Value, bool)> {
    let mall = Mall::open(profile, clock)?;
    let at = mall.summary()?;
    let project = match at["projects"][0]["id"].as_str() { Some(id) => id.to_owned(), None => mall.claim("single")?["id"].as_str().unwrap_or("").to_owned() };
    let latest = mall.summary()?["receipts"].as_array().and_then(|l| l.iter().find(|r| r["project"] == project)).and_then(|r| js::safe_int(&r["id"]));
    let receipt = match latest { Some(id) => mall.receipt(id)?, None => mall.run(&project, true, None, None)? };
    let ready = receipt.get("status").is_some_and(|s| s == "review");
    Ok((json!({ "profile": profile.to_string_lossy(), "receipt": receipt }), ready))
}
