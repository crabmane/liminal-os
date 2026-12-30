//! The agent runtime of the native edition, ported from src/harness. It has no window: the app drives
//! it over one harness.db per world. Every state it reports comes from a typed, persisted event.
#![forbid(unsafe_code)]
pub mod academy;
pub mod approval_office;
pub mod autonomy;
pub mod avatar;
mod check;
pub mod classes;
pub mod crew;
pub mod db;
pub mod economy;
pub mod events;
pub mod hr;
pub mod index;
pub mod ledger;
pub mod library;
pub mod memory;
pub mod office;
pub mod org;
mod pattern;
pub mod personnel;
pub mod planning;
pub mod providers;
pub mod runner;
pub mod tools;
pub mod treasury;

pub use index::{Harness, How};
pub use runner::Runner;
