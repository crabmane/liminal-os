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
