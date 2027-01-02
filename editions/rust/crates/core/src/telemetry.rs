//! The Server Room's numbers, measured when asked (src/core/telemetry.js). Nothing here is estimated or
//! simulated: a value that is not known is null, and the panel says so.
//! What `Readings::measure` reads without a system library: on Linux everything the original shows of
//! the computer, from /proc, and this process's own memory. Not measured: a process's share of the
//! processor anywhere, and on Windows and macOS the memory, load and uptime.
use liminal_base::{clock, js, json, Value};

const MB: f64 = 1_048_576.0;
/// What the system says of itself. Bytes and seconds, as Node's `os` gives them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Readings { pub platform: String, pub arch: String, pub cpus: Option<usize>, pub total: Option<f64>, pub free: Option<f64>, pub load: Option<[f64; 3]>, pub uptime: Option<f64> }

/// `metrics` is a list of `{type, cpu: {percentCPUUsage}, memory: {workingSetSize}}`, in kilobytes, one
/// for each process of the app.
pub fn machine_telemetry(os: &Readings, metrics: &[Value], harness: &Value, now: i64) -> Value {
    let mb = |b: Option<f64>| b.map(|b| js::num(js::round(b / MB)));
    let processes: Vec<Value> = metrics.iter().map(|m| {
        let kind = Some(&m["type"]).filter(|t| !t.is_null()).map_or("?".into(), |t| js::string(Some(t)));
        json!({"type": js::head(&kind, 40), "cpu": js::num(js::round(m["cpu"]["percentCPUUsage"].as_f64().unwrap_or(0.0) * 10.0) / 10.0), "memoryMB": js::num(js::round(m["memory"]["workingSetSize"].as_f64().unwrap_or(0.0) / 1024.0))})
    }).collect();
    let used: f64 = processes.iter().filter_map(|p| p["memoryMB"].as_f64()).sum();
    let load = os.load.filter(|_| os.platform != "win32").map(|l| l.map(|n| js::num(js::round(n * 100.0) / 100.0)).to_vec());
    json!({"measuredAt": clock::iso(now),
        "system": {"platform": os.platform, "arch": os.arch, "cpus": os.cpus, "totalMB": mb(os.total), "freeMB": mb(os.free), "load": load, "uptimeHours": os.uptime.map(|s| js::num(js::round(s / 360.0) / 10.0))},
        "app": {"processes": processes, "memoryMB": js::num(used)}, "harness": harness})
}
/// A field of /proc/meminfo or /proc/self/status, which are both in kilobytes.
fn field(text: &str, name: &str) -> Option<f64> { text.lines().find_map(|l| l.strip_prefix(name)?.strip_prefix(':')?.split_whitespace().next()?.parse().ok()) }
impl Readings {
    pub fn measure() -> Self {
        let platform = match std::env::consts::OS { "windows" => "win32", "macos" => "darwin", other => other };
        let arch = match std::env::consts::ARCH { "x86_64" => "x64", "aarch64" => "arm64", "x86" => "ia32", other => other };
        let read = |f: &str| if cfg!(target_os = "linux") { std::fs::read_to_string(f).ok() } else { None };
        let numbers = |f: &str| read(f).map(|t| t.split_whitespace().map_while(|n| n.parse::<f64>().ok()).collect::<Vec<_>>());
        let memory = read("/proc/meminfo").unwrap_or_default();
        Self {
            platform: platform.into(), arch: arch.into(), cpus: std::thread::available_parallelism().ok().map(usize::from),
            total: field(&memory, "MemTotal").map(|k| k * 1024.0), free: field(&memory, "MemAvailable").or_else(|| field(&memory, "MemFree")).map(|k| k * 1024.0),
            load: numbers("/proc/loadavg").and_then(|l| l.get(..3)?.try_into().ok()), uptime: numbers("/proc/uptime").and_then(|l| l.first().copied()),
        }
    }
}
/// The filesystem that holds the already selected profile, not the whole computer or a model's disk.
/// Available bytes exclude filesystem-reserved blocks. Never return a fabricated zero on failure.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DiskSpace { pub free: u64, pub total: u64 }
impl DiskSpace {
    #[cfg(any(test, target_os = "linux", target_os = "macos"))]
    fn blocks(unit: u64, available: u64, total: u64) -> Option<Self> {
        if unit == 0 || total == 0 || available > total { return None; }
        Some(Self { free: unit.checked_mul(available)?, total: unit.checked_mul(total)? })
    }
    pub fn measure(profile: &std::path::Path) -> Option<Self> {
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        {
            use rustix::fs::{fstatvfs, open, Mode, OFlags};
            // An existing directory only. No file contents, shell, mount enumeration, or write.
            // Read the opened directory's volume; do not follow a replaced final symlink.
            let fd = open(profile, OFlags::RDONLY | OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC, Mode::empty()).ok()?;
            let v = fstatvfs(&fd).ok()?;
            Self::blocks(v.f_frsize, v.f_bavail, v.f_blocks)
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos")))]
        { let _ = profile; None }
    }
    /// Same rounded GB (binary units) as the original Local Models disk display.
    pub fn model_fit(self) -> Value {
        let gb = |b: u64| js::round(b as f64 / 1_073_741_824.0 * 10.0) / 10.0;
        json!({ "freeGB": gb(self.free), "totalGB": gb(self.total) })
    }
}

/// This app's own memory in megabytes, where the system tells it without a library.
pub fn own_memory_mb() -> Option<f64> {
    if !cfg!(target_os = "linux") { return None; }
    field(&std::fs::read_to_string("/proc/self/status").ok()?, "VmRSS").map(|k| js::round(k / 1024.0))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn disk_counts_use_allocation_units_and_never_invent_capacity() {
        let d = DiskSpace::blocks(4096, 0, 100).unwrap();
        assert_eq!(d, DiskSpace { free: 0, total: 409600 });
        assert!(DiskSpace::blocks(0, 1, 2).is_none());
        assert!(DiskSpace::blocks(4096, 3, 2).is_none());
        assert!(DiskSpace::blocks(4096, 0, 0).is_none());
        assert!(DiskSpace::blocks(u64::MAX, 1, 2).is_none());
        assert_eq!(DiskSpace::blocks(1_073_741_824, 3, 10).unwrap().model_fit(), json!({"freeGB": 3.0, "totalGB": 10.0}));
    }
    #[test]
    fn disk_read_is_bound_to_an_existing_directory() {
        let root = std::env::temp_dir().join(format!("liminal-disk-{}", liminal_base::ids::uuid()));
        std::fs::create_dir(&root).unwrap();
        let file = root.join("file");
        std::fs::write(&file, b"kept").unwrap();
        assert!(DiskSpace::measure(&file).is_none());
        assert!(DiskSpace::measure(&root.join("missing")).is_none());
        #[cfg(any(target_os = "linux", target_os = "macos"))]
        {
            let d = DiskSpace::measure(&root).expect("the fixture volume reports its counters");
            assert!(d.total > 0 && d.free <= d.total);
            let link = root.join("alias");
            std::os::unix::fs::symlink(&root, &link).unwrap();
            assert!(DiskSpace::measure(&link).is_none());
            std::fs::remove_file(link).unwrap();
        }
        #[cfg(not(any(target_os = "linux", target_os = "macos")))]
        assert!(DiskSpace::measure(&root).is_none());
        assert_eq!(std::fs::read(&file).unwrap(), b"kept");
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn what_is_measured_is_real_and_the_rest_is_left_out() {
        let r = Readings::measure();
        assert!(!r.platform.is_empty() && !r.arch.is_empty() && r.cpus.is_some());
        if cfg!(target_os = "linux") { assert!(r.total > r.free && r.free > Some(0.0) && r.load.is_some() && r.uptime > Some(0.0) && own_memory_mb() > Some(0.0)); }
        else { assert!(r.total.is_none() && r.free.is_none() && r.load.is_none() && r.uptime.is_none() && own_memory_mb().is_none()); }
        assert_eq!(field("MemTotal:       16 kB\nMemTotalX: 3 kB\n", "MemTotal"), Some(16.0));
    }
}
