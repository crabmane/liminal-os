//! What only the Godot editions of LIMINAL OS have, ported from editions/godot/src and
//! editions/godot-3d. Rules and saved data, no screens. docs/rust/GODOT.md says what every file of
//! those editions is and what became of it.
//! A Godot profile is read from a copy and never written: `profile::Profile` holds what that edition
//! would save as text, and nothing in this crate opens a file for writing.
#![forbid(unsafe_code)]
pub mod abyssal;
pub mod afterhours;
pub mod agent_policy;
pub mod atlas;
pub mod board_clearing;
pub mod classes;
pub mod community_layout;
pub mod concourse;
pub mod crew_card;
pub mod crew_memory;
pub mod crossroads;
pub mod custom_crew;
pub mod dead_signal;
pub mod demo_check;
pub mod exact_text;
pub mod gd;
pub mod hand_down;
pub mod multiverse;
pub mod poolnet;
pub mod profile;
pub mod rail_desk;
pub mod recovery_check;
pub mod scoped_text;
pub mod session_capture;
pub mod somnia;
pub mod somnia_life;
pub mod team_report;
pub mod typed_expenses;
pub mod usage_ledger;
pub mod workbench;
pub mod world_bundle;
pub mod world_packages;
pub mod world_registry;
