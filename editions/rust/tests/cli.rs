use std::process::Command;
fn run(args:&[&str])->std::process::Output { Command::new(env!("CARGO_BIN_EXE_liminal-os")).args(args).output().unwrap() }
#[test] fn existing_directory_and_subway_are_reachable(){
    let directory=run(&["directory","Treasury"]);
    assert!(directory.status.success());
    assert!(String::from_utf8(directory.stdout).unwrap().contains("treasury\tTRS\tTreasury"));
    let trip=run(&["trip","1","1","3","0"]);
    assert!(trip.status.success());
    assert_eq!(String::from_utf8(trip.stdout).unwrap(),"3 stops, 5.3 modeled minutes\nLine 2 east, 2 stops, then Line D north, 1 stop\n");
    let station=run(&["station","1","1"]);
    assert!(station.status.success());
    assert!(String::from_utf8(station.stdout).unwrap().starts_with("st_1_1\tCentral\t"));
}
#[test] fn invalid_input_refused(){
    for args in [&["trip","4001","0","0","0"][..],&["district","NaN","0"][..],&["station","1"][..],&["unknown"][..]] {
        let result=run(args);
        assert_eq!(result.status.code(),Some(2));
        assert!(result.stdout.is_empty());
    }
}

/// The road an outside program takes: the app is started with the secret in its environment, and answers
/// over standard input and output only what the access opens.
#[test]
fn a_program_with_an_access_is_served_from_a_profile_of_this_edition_only() {
    use liminal_base::{ids, json, Clock};
    use liminal_harness::{mcp_server::VARIABLE, Harness, How};
    use std::io::Write;
    let root = std::env::temp_dir().join(format!("liminal-serve-{}", ids::uuid()));
    let dir = root.join("harness");
    std::fs::create_dir(&root).unwrap();
    let h = Harness::open(&dir, Clock::system(), How::default()).unwrap();
    let made = h.create_grant(&json!({ "name": "Helper", "capabilities": ["org.read"], "allProjects": true, "days": 1 })).unwrap();
    let ask = |secret: &str, lines: &str| {
        let mut p = std::process::Command::new(env!("CARGO_BIN_EXE_liminal-os")).args(["mcp", "serve", "--dir"]).arg(&dir).env(VARIABLE, secret)
            .stdin(std::process::Stdio::piped()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().unwrap();
        p.stdin.take().unwrap().write_all(lines.as_bytes()).ok();
        let o = p.wait_with_output().unwrap();
        (o.status.success(), String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap())
    };
    let hello = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-06-18\",\"capabilities\":{},\"clientInfo\":{\"name\":\"t\",\"version\":\"1\"}}}\n{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}\n{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}\n";
    let (ok, out, err) = ask(&made.secret, hello);
    assert!(!ok && out.is_empty() && err.contains("not in a profile of the native edition"), "{err}");
    std::fs::write(root.join("native-edition.json"), "{}").unwrap();
    let (ok, out, err) = ask(&made.secret, hello);
    assert!(ok, "{err}");
    assert_eq!(out.lines().count(), 2, "{out}");
    assert!(out.contains("organization") && !out.contains("propose_task") && !out.contains(&made.secret), "{out}");
    let (ok, out, err) = ask("lmcp_wrong", hello);
    assert!(!ok && out.is_empty() && err.contains("This secret opens nothing here."), "{err}");
    h.revoke_grant(&made.grant.id).unwrap();
    assert!(!ask(&made.secret, hello).0);
    drop(h);
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn godot_previews_match_the_same_person_and_never_open_the_native_profile() {
    use serde_json::{json, Value};
    use std::fs;
    let dir = std::env::temp_dir().join(format!("liminal-inspect-{}", liminal_base::ids::uuid()));
    fs::create_dir(&dir).unwrap();
    let target = dir.join("native");
    let file = dir.join("copy.json");
    let run = |kind: &str| Command::new(env!("CARGO_BIN_EXE_liminal-os"))
        .env("LIMINAL_NATIVE_PROFILE", &target)
        .args(["inspect-godot", kind]).arg(&file).output().unwrap();
    let id = "00000000-0000-4000-8000-000000000034";
    let local = "crew-00000000000040008000000000000034";
    let colony = json!({
        "version":1, "notes":{"room":"private note"}, "worker_handoff":{"token":"private grant"},
        "custom_crew":{"version":1, "members":[{"id":local, "name":"private name"}]},
        "multiverse":{"schema":1, "visitors":{"you":{"world":"mall", "ride":{"to":"eternal-transit", "started":1, "arrives":13}}}}
    });
    let card = json!({"format":"liminal-3d-traveler/1","id":id,"name":"private name"});
    let export = json!({"format":"liminal-identity/1","edition":"electron","exportedAt":"2026-12-30T12:00:00.000Z",
        "identities":[{"id":id,"name":"private name","profession":"private role"}]});
    for (kind, raw) in [("2d", &colony), ("3d", &card), ("crew", &export)] {
        let original = raw.to_string();
        fs::write(&file, &original).unwrap();
        let result = run(kind);
        assert!(result.status.success(), "{kind}: {}", String::from_utf8_lossy(&result.stderr));
        let report: Value = serde_json::from_slice(&result.stdout).unwrap();
        assert_eq!(report["readOnly"], true);
        let identity = if kind == "3d" { &report["traveler"] } else { &report["crew"][0] };
        assert_eq!(identity["id"], id);
        assert_eq!(identity["localId"], local);
        if kind == "2d" {
            assert_eq!(report["notes"], 1);
            assert_eq!(report["travelers"], json!([{"localId":"you","world":"mall","travelingTo":"eternal-transit"}]));
        }
        assert!(!report.to_string().contains("private"));
        assert!(result.stderr.is_empty());
        assert_eq!(fs::read_to_string(&file).unwrap(), original);
        assert!(!target.exists());
    }
    let refused = |kind| {
        let result = run(kind);
        assert_eq!(result.status.code(), Some(2), "{kind}: {result:?}");
        assert!(result.stdout.is_empty());
        assert!(!String::from_utf8_lossy(&result.stderr).contains("private"));
    };
    let mut duplicate = export.clone();
    duplicate["identities"].as_array_mut().unwrap().push(export["identities"][0].clone());
    fs::write(&file, duplicate.to_string()).unwrap();
    refused("crew");
    fs::write(&file, colony.to_string()).unwrap();
    refused("3d");
    let lease = dir.join("copy.json.writer");
    fs::create_dir(&lease).unwrap();
    refused("2d");
    fs::remove_dir(&lease).unwrap();
    for bad in [vec![0xff], b"{\"version\":1}\0garbage".to_vec(), vec![b'['; 1024], vec![b' '; 1_048_577]] {
        fs::write(&file, &bad).unwrap();
        refused("2d");
        assert_eq!(fs::read(&file).unwrap(), bad);
    }
    fs::remove_file(&file).unwrap();
    refused("2d");
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
    fs::remove_dir(dir).unwrap();
}

#[test]
fn pathtrace_photo_is_a_real_binary_image_and_does_not_open_a_profile() {
    let dir = std::env::temp_dir().join(format!("liminal-photo-{}", liminal_base::ids::uuid()));
    let result = Command::new(env!("CARGO_BIN_EXE_liminal-os"))
        .env("LIMINAL_NATIVE_PROFILE", &dir).arg("pathtrace-city").output().unwrap();
    assert!(result.status.success(), "{}", String::from_utf8_lossy(&result.stderr));
    let header = b"P6\n160 90\n255\n";
    assert!(result.stdout.starts_with(header));
    assert_eq!(result.stdout.len(), header.len() + 160 * 90 * 3);
    assert!(result.stdout[header.len()..].windows(2).any(|p| p[0] != p[1]));
    assert!(!dir.exists());
    let invalid = run(&["pathtrace-city", "unbounded"]);
    assert_eq!(invalid.status.code(), Some(2));
    assert!(invalid.stdout.is_empty());
}
