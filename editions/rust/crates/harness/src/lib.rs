//! The agent runtime of the native edition, ported from src/harness. It has no window: the app drives
//! it over one harness.db per world. Every state it reports comes from a typed, persisted event.
#![forbid(unsafe_code)]
pub mod academy;
pub mod approval_office;
pub mod auth;
pub mod automation;
pub mod autonomy;
pub mod avatar;
pub mod campaigns;
mod check;
mod comms_text;
pub mod classes;
pub mod crew;
pub mod crm;
pub mod db;
pub mod devtools;
pub mod economy;
pub mod events;
mod fold;
mod http;
pub mod hr;
pub mod index;
pub mod integrations;
pub mod ledger;
pub mod library;
mod link;
pub mod media;
pub mod media_files;
pub mod memory;
pub mod models;
pub mod net_log;
pub mod office;
pub mod org;
use liminal_base::pattern;
pub mod personnel;
pub mod planning;
pub mod providers;
pub mod runner;
pub mod sandbox;
pub mod site_files;
pub mod site_rules;
pub mod tools;
pub mod treasury;
pub mod watch;
pub mod web_studio;

pub use index::{Harness, How};
pub use runner::Runner;
