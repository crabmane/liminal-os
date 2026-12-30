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
