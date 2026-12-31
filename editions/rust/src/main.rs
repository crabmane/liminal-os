//! LIMINAL OS as one native program: the 2D mall, the 3D mall and the desktop tools in one window.
#![forbid(unsafe_code)]
mod app;
mod arrival;
mod cine;
mod city;
mod city_life;
mod city_view;
mod cli;
mod finder;
mod godot;
mod gpu;
mod gpu_models;
mod home;
mod health;
mod keep;
mod local_models;
mod panels;
mod maps;
mod measured;
mod profile;
mod rail_art;
mod rail_concourse;
mod rail_view;
mod railway;
mod rooms3d;
mod safe_start;
mod session;
mod sky;
mod stage;
mod theme;
mod view3d;
use app::{App, Start, View};

/// The window's own options; anything else is one of the read-only commands.
fn window(args: &[String]) -> Result<Option<Start>, String> {
    if args.first().is_some_and(|a| !a.starts_with("--") || a == "--help") { return Ok(None); }
    let mut s = Start::default();
    let mut a = args.iter();
    while let Some(flag) = a.next() {
        if flag == "--safe-mode" { s.safe = true; continue; }
        let v = a.next().ok_or_else(|| format!("{flag} needs a value. Run --help."))?;
        match flag.as_str() {
            "--profile" => s.profile = Some(v.into()),
            "--panel" => s.panel = Some(panels::known(v).map(|_| v.clone()).ok_or("--panel is the id of a tool. The directory command lists them.")?),
            "--world" => s.world = Some(v.clone()),
            "--shot" => s.shot = Some(v.into()),
            "--view" => s.view = Some(match v.as_str() { "2d" => View::Flat, "3d" => View::Solid, "walk" => View::Walk,
                "colony" => View::Colony, "colony3d" => View::ColonySolid, "city" => View::City,
                "rooms" => View::Rooms, "atrium" => View::RoomsAt("atrium"), "court" => View::RoomsAt("court"), "flight" => View::RoomsAt("flight"),
                "railway" => View::Railway, "room" => View::RoomFlat, "room3d" => View::RoomSolid, "pc" => View::RoomPc,
                _ => return Err("--view is 2d, 3d, walk, colony, colony3d, city, railway, room, room3d, pc, rooms, atrium, court or flight.".into()) }),
            "--at" => s.at = Some(v.split_once(',').and_then(|(x, y)| Some((x.trim().parse().ok()?, y.trim().parse().ok()?))).ok_or("--at is a tile, such as 5,8.")?),
            // Choices of the city for a picture: "preset=cine,clock=night,weather=rain,mode=top,go=central.admin-tower".
            "--city" => s.city = Some(v.split(',').map(|w| w.split_once('=').map(|(k, v)| (k.trim().to_owned(), match v.trim() { "true" => true.into(), "false" => false.into(), v => v.into() }))).collect::<Option<serde_json::Map<_, _>>>().ok_or("--city is a list such as preset=cine,clock=night,weather=rain.")?.into()),
            _ => return Err("Unknown command or wrong argument count. Run --help.".into()),
        }
    }
    if s.city.is_some() && s.shot.is_none() { return Err("--city goes with --shot: it is for a picture, and changes no saved choice.".into()); }
    Ok(Some(s))
}
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let done = window(&args).and_then(|w| match w {
        None => cli::run(&args),
        Some(start) => {
            let options = eframe::NativeOptions { viewport: eframe::egui::ViewportBuilder::default().with_title("LIMINAL OS").with_inner_size([1180.0, 760.0]).with_min_inner_size([560.0, 380.0]), ..Default::default() };
            eframe::run_native("LIMINAL OS", options, Box::new(|cc| Ok(Box::new(App::new(cc, start))))).map_err(|e| format!("The window could not be opened: {e}"))
        }
    });
    if let Err(e) = done { eprintln!("{e}"); std::process::exit(2); }
}
