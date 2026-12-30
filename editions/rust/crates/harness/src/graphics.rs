//! The graphics cards of this computer and, where a driver reports it, their memory and load, ported from
//! src/core/graphics.js. Every number is read from the driver when asked. A card whose driver offers no number
//! here is listed with null, never with a guess from its name.
use crate::devtools::{run_program, scrubbed_env};
use liminal_base::{js, json, Value};
use std::path::{Path, PathBuf};
use std::process::Command;

const VENDORS: &[(u32, &str)] = &[(0x10de, "NVIDIA"), (0x1002, "AMD"), (0x1022, "AMD"), (0x8086, "Intel"), (0x106b, "Apple"), (0x5143, "Qualcomm"), (0x14e4, "Broadcom")];
/// NVIDIA installs a program with its driver. One fixed path, fixed arguments, no shell.
pub const SMI_ARGS: &[&str] = &["--query-gpu=name,memory.total,memory.used,utilization.gpu", "--format=csv,noheader,nounits"];
const DRM: &str = "/sys/class/drm";

fn number(v: &str) -> Option<i64> { let v = js::trim(v); ((1..=15).contains(&v.len()) && v.bytes().all(|b| b.is_ascii_digit())).then(|| v.parse().ok())? }
fn megabytes(n: i64) -> i64 { (n as f64 / 1_048_576.0).round() as i64 }

/// AMD's Linux driver keeps these three files for each card below `drm`.
pub fn amd_cards(drm: &Path) -> Vec<Value> {
    let card = |n: &str| n.strip_prefix("card").is_some_and(|d| (1..=3).contains(&d.len()) && d.bytes().all(|b| b.is_ascii_digit()));
    let mut names: Vec<String> = std::fs::read_dir(drm).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).filter(|n| card(n)).collect();
    names.sort();
    names.iter().filter_map(|n| {
        let read = |file: &str| std::fs::read(drm.join(n).join("device").join(file)).ok().and_then(|b| number(&String::from_utf8_lossy(&b)));
        let total = read("mem_info_vram_total").filter(|t| *t > 0)?;
        Some(json!({ "vendor": "AMD", "name": null, "totalMB": megabytes(total), "usedMB": read("mem_info_vram_used").map(megabytes), "busy": read("gpu_busy_percent") }))
    }).collect()
}
pub fn smi_path(platform: &str, system_root: &str) -> Option<PathBuf> {
    if platform == "linux" { return Some("/usr/bin/nvidia-smi".into()); }
    let b = system_root.as_bytes();
    let plain = (4..=63).contains(&b.len()) && b[0].is_ascii_alphabetic() && &b[1..3] == b":\\" && b[3..].iter().all(|c| c.is_ascii_alphanumeric() || b"_\\".contains(c));
    (platform == "win32" && plain).then(|| format!("{}\\System32\\nvidia-smi.exe", system_root.trim_end_matches('\\')).into())
}
pub fn read_smi(text: &str) -> Vec<Value> {
    text.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).filter(|l| !l.is_empty()).take(16).map(|line| {
        let mut v = line.split(',').map(js::trim);
        let name: String = v.next().unwrap_or("").chars().filter(|c| (' '..='~').contains(c)).take(60).collect();
        let (total, used, busy) = (v.next().and_then(number), v.next().and_then(number), v.next().and_then(number));
        json!({ "vendor": "NVIDIA", "name": Some(name).filter(|n| !n.is_empty()), "totalMB": total, "usedMB": used, "busy": busy })
    }).collect()
}
/// What NVIDIA's own program says, or nothing where it is not installed, fails, or says too much or too late.
pub fn ask_smi(program: &Path) -> Vec<Value> {
    if !program.exists() { return Vec::new(); }
    let ran = run_program(Command::new(program).args(SMI_ARGS).env_clear().envs(scrubbed_env()), None, 4000, 65_536);
    ran.ok().filter(|r| r.code == Some(0)).map(|r| read_smi(&r.out)).unwrap_or_default()
}
/// The cards that were measured, then the makers the window system lists (`listed`, by their PCI number) that were not.
pub fn merged(nvidia: Vec<Value>, amd: Vec<Value>, listed: &[u32]) -> Vec<Value> {
    let mut all: Vec<Value> = nvidia.into_iter().chain(amd).collect();
    let others: Vec<&str> = listed.iter().filter_map(|id| VENDORS.iter().find(|v| v.0 == *id)).map(|v| v.1).filter(|v| !all.iter().any(|c| c["vendor"] == *v)).collect();
    all.extend(others.into_iter().map(|v| json!({ "vendor": v, "name": null, "totalMB": null, "usedMB": null, "busy": null })));
    all
}
pub fn graphics_cards(listed: &[u32]) -> Vec<Value> {
    let platform = if cfg!(target_os = "linux") { "linux" } else if cfg!(windows) { "win32" } else { "other" };
    let program = smi_path(platform, &std::env::var("SystemRoot").unwrap_or_default());
    merged(program.map(|p| ask_smi(&p)).unwrap_or_default(), if platform == "linux" { amd_cards(Path::new(DRM)) } else { Vec::new() }, listed)
}
