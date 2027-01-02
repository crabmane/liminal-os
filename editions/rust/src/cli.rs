//! The read-only commands of the first migration slice: names, districts, stations and trips.
use liminal_city::{district_at,district_name,find_panels,station,trip,Grid,DEFAULT_SEED,DISTRICTS};
fn number(s:&str)->Result<i32,String>{s.parse().map_err(|_|"Expected an integer coordinate.".to_owned())}
fn grid(x:&str,z:&str)->Result<Grid,String>{Grid::new(number(x)?,number(z)?).map_err(str::to_owned)}
/// What a program that was given access starts. Standard output carries its messages and nothing else.
fn serve(dir:&str)->Result<(),String>{
    use liminal_harness::{comms::NoAnswer,mcp_server};
    let run=||->liminal_base::Res<Result<(),NoAnswer>>{
        let secret=mcp_server::take_secret()?;
        let h=liminal_harness::Harness::open(&crate::session::served(dir.as_ref())?,liminal_base::Clock::system(),liminal_harness::How{expire:false,attach:true})?;
        let Some(id)=h.authenticate_grant(Some(&secret))? else {return Ok(Err(NoAnswer::Refused));};
        Ok(mcp_server::serve(&h,&id,std::io::stdin(),std::io::stdout(),std::io::stderr()))
    };
    match run().map_err(|e|e.0)? {
        Ok(())=>Ok(()),
        Err(NoAnswer::Failed(e))=>Err(e.0),
        Err(_)=>Err("This secret opens nothing here. It may be wrong, or the access was revoked or has ended. The Communications Center lists them.".into()),
    }
}
pub fn run(args:&[String])->Result<(),String>{
    let a:Vec<&str>=args.iter().map(String::as_str).collect();
    match a.as_slice() {
        ["--help"] | ["help"] => {
            println!("LIMINAL OS (native edition, migration preview)\n                (no command) — open the app in its own profile\n                --safe-mode — hold every agent, plugin and schedule until the next start\n                --panel <id>, --world <id>, --view 2d|3d|walk|colony|city|railway|room|rooms, --at <x,y> — what the window shows first\n                --profile <folder> — look at a copy of a saved profile\n                --shot <file.png> — save a picture of the window and close it\n                --city <choice=value,…> — the city's look, hour or weather for that picture, and go or inside=<building id>\n                inspect-godot <2d|3d|crew> <absolute-copy.json> — compare identity IDs without opening a profile for writing\n                pathtrace-city [photo] — output a bounded CPU path-traced original-city PPM still to stdout\n                directory [query] — search existing application names (read-only)\n                mcp serve --dir <world folder> — what a program you gave access starts; the secret is read from LIMINAL_MCP_SECRET
                districts — list the twelve existing districts\n                district <chunk-x> <chunk-z> [seed] — inspect a generated district\n                station <grid-x> <grid-z> [seed] — inspect a generated subway station\n                trip <from-x> <from-z> <to-x> <to-z> — plan a subway ride");
        }
        ["inspect-godot", kind, file] => {
            let report = crate::godot::inspect(kind, std::path::Path::new(file)).map_err(|e| e.0)?;
            println!("{report}");
        }
        ["pathtrace-city"] | ["pathtrace-city", "photo"] => {
            use std::io::Write;
            let ppm = liminal_city::cine::pathtrace::photo(a.len() == 2)?;
            std::io::stdout().lock().write_all(&ppm).map_err(|e| format!("Could not write path traced photo: {e}"))?;
        }
        ["directory"] | ["directory", _] => {
            for (id,code,label) in find_panels(a.get(1).copied().unwrap_or("")) {println!("{id}\t{code}\t{label}");}
        }
        ["mcp","serve","--dir",dir] => return serve(dir),
        ["mcp",..] => return Err("Use: mcp serve --dir <world folder>. The secret is read from LIMINAL_MCP_SECRET and never from the command line.".into()),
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
