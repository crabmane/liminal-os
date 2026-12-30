//! The read-only commands of the first migration slice: names, districts, stations and trips.
use liminal_city::{district_at,district_name,find_panels,station,trip,Grid,DEFAULT_SEED,DISTRICTS};
fn number(s:&str)->Result<i32,String>{s.parse().map_err(|_|"Expected an integer coordinate.".to_owned())}
fn grid(x:&str,z:&str)->Result<Grid,String>{Grid::new(number(x)?,number(z)?).map_err(str::to_owned)}
pub fn run(args:&[String])->Result<(),String>{
    let a:Vec<&str>=args.iter().map(String::as_str).collect();
    match a.as_slice() {
        ["--help"] | ["help"] => {
            println!("LIMINAL OS (native edition, migration preview)\n                (no command) — open the app in its own profile\n                --panel <id>, --world <id>, --view 2d|3d|walk, --at <x,y> — what the window shows first\n                --profile <folder> — look at a copy of a saved profile\n                --shot <file.png> — save a picture of the window and close it\n                directory [query] — search existing application names (read-only)\n                districts — list the twelve existing districts\n                district <chunk-x> <chunk-z> [seed] — inspect a generated district\n                station <grid-x> <grid-z> [seed] — inspect a generated subway station\n                trip <from-x> <from-z> <to-x> <to-z> — plan a subway ride");
        }
        ["directory"] | ["directory", _] => {
            for (id,code,label) in find_panels(a.get(1).copied().unwrap_or("")) {println!("{id}\t{code}\t{label}");}
        }
        ["districts"] => for &(id,name,x,z) in DISTRICTS {println!("{id}\t{name}\t{x},{z}");},
        ["district",x,z] | ["district",x,z,_] => {
            let d=district_at(number(x)?,number(z)?).map_err(str::to_owned)?;
            println!("{}\t{}\t{},{}\tchunk {},{}",d.id,district_name(a.get(3).copied().unwrap_or(DEFAULT_SEED),d.grid),d.grid.x,d.grid.z,d.i,d.j);
        }
        ["station",x,z] | ["station",x,z,_] => {
            let s=station(a.get(3).copied().unwrap_or(DEFAULT_SEED),grid(x,z)?);
            println!("{}\t{}\t{},{}\t{}",s.id,s.name,s.x,s.z,s.lines.join(" and "));
        }
        ["trip",x,z,tx,tz] => {
            let t=trip(grid(x,z)?,grid(tx,tz)?).map_err(str::to_owned)?;
            println!("{} stops, {}.{} modeled minutes\n{}",t.stops,t.tenths/10,t.tenths%10,t.words());
        }
        _ => return Err("Unknown command or wrong argument count. Run --help.".to_owned()),
    }
    Ok(())
}
