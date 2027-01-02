//! What only the Godot editions of LIMINAL OS have, ported from editions/godot/src and
//! editions/godot-3d. Rules and saved data, no screens. docs/rust/GODOT.md says what every file of
//! those editions is and what became of it.
//! A Godot profile is read from a copy and never written: `profile::Profile` holds what that edition
//! would save as text, and nothing in this crate opens a file for writing.
#![forbid(unsafe_code)]
pub mod abyssal;
pub mod afterhours;
pub mod agent_policy;
pub mod approved_handoff;
pub mod atlas;
pub mod board_clearing;
pub mod casebook;
pub mod city_gen;
pub mod classes;
pub mod colony;
pub mod community_layout;
pub mod concourse;
pub mod core_snapshot;
pub mod crew_card;
pub mod crew_life;
pub mod crew_memory;
pub mod crossroads;
pub mod custom_crew;
pub mod dead_signal;
pub mod demo_check;
pub mod exact_text;
pub mod factions;
pub mod freight;
pub mod gd;
pub mod guide_check;
pub mod guide_flow;
pub mod guide_night;
pub mod hand_down;
pub mod multiverse;
pub mod poolnet;
pub mod preview_note;
pub mod profile;
pub mod rail_desk;
pub mod recovery_check;
pub mod reply_wait;
pub mod research;
pub mod scoped_text;
pub mod server_room;
pub mod road_weather;
pub mod session_capture;
pub mod somnia;
pub mod somnia_life;
pub mod team_report;
pub mod traveler;
pub mod typed_expenses;
pub mod usage_ledger;
pub mod wing_buildings;
pub mod wings;
pub mod workbench;
pub mod world_bundle;
pub mod world_packages;
pub mod world_registry;
