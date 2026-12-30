//! The one request of src/core/weather.js. `liminal_core::weather::Station` says when it is due and what its address
//! is, and takes the body back; nothing of an error leaves here.
use crate::http::{self, Ask, Miss};
use crate::net_log;
use crate::providers::Stop;
use std::time::Duration;

const SERVICE: &str = "https://api.open-meteo.com";
const MOST: usize = 32_768;

/// The body of a good answer to `Request::address`. No redirect is followed and no cookie is sent.
pub fn forecast(address: &str, stop: &Stop) -> Option<Vec<u8>> { forecast_from(SERVICE, address, stop) }
/// The same from a stand-in for the service.
pub fn forecast_from(service: &str, address: &str, stop: &Stop) -> Option<Vec<u8>> {
    let path = address.strip_prefix(SERVICE).filter(|p| p.starts_with("/v1/forecast?"))?;
    let url = format!("{service}{path}");
    let send = || http::send(&Ask { url: &url, method: "GET", headers: &[], body: None, timeout: Duration::from_secs(10) }, stop).and_then(|a| if (300..400).contains(&a.status) { Err(Miss::Failed("ERROR")) } else { Ok(a) });
    net_log::sent(&url, "weather", "weather", send).ok().filter(http::Answer::ok)?.read(MOST).ok()
}
