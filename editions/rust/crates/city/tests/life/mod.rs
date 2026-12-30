//! What moves, plays and is told, as scripts/rust-city-life.mjs recorded it.
use super::{building_by_id, directory, json, live, n, ns, people, sha, spaces, transit, Args, Edits, Held, Streets, Value};
use liminal_base::js;
use liminal_city::generate::block_of;
use liminal_city::interior::interior;
use liminal_city::{brakes::Brakes, folk, game, glb, kit, records, rides, scenes, walks};

/// The original kept these to seven digits after the point; a last digit may fall either way.
pub fn roughly(got: &Value, want: &Value) -> bool {
    match (got, want) {
        (Value::Number(x), Value::Number(y)) => (x.as_f64().unwrap() - y.as_f64().unwrap()).abs() <= 1.01e-7,
        (Value::Array(x), Value::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(x, y)| roughly(x, y)),
        _ => got == want,
    }
}
fn spot(v: &Value) -> (f64, f64) { (v[0].as_f64().unwrap(), v[1].as_f64().unwrap()) }
fn at((x, z): (f64, f64)) -> Value { ns(&[x, z]) }
fn chunk_of(v: f64) -> i64 { (v / 64.0).floor() as i64 }
fn list(v: &Value) -> &[Value] { v.as_array().map_or(&[], Vec::as_slice) }
fn way(r: rides::Ride) -> Value {
    json!({ "kind": r.kind, "seconds": n(r.seconds), "metres": n(r.metres), "at": ([-1.0, 0.0, 0.7, 1.9, 2.6, 3.3, 5.5, 8.8, 40.0].map(|t| {
        let p = r.at(t);
        let mut v = json!({ "x": n(p.x), "z": n(p.z), "y": n(p.y), "yaw": n(p.yaw), "pitch": n(p.pitch) });
        if let Some(l) = p.leg { v["leg"] = json!(match l { rides::Leg::Leave => "leave", rides::Leg::Tunnel => "tunnel", rides::Leg::Arrive => "arrive" }); }
        v
    })) })
}
fn used(r: &scenes::Used) -> Value { json!({ "id": r.id, "name": r.name, "tokens": n(r.tokens), "tasks": r.tasks }) }
fn somebody(p: &folk::Somebody) -> Value {
    json!({ "id": p.id, "role": p.role, "look": { "top": p.look.top, "bottom": p.look.bottom, "skin": p.look.skin, "hair": p.look.hair, "hat": p.look.hat }, "warm": p.warm, "umbrella": p.umbrella, "torch": p.torch, "turn": p.turn, "height": n(p.height), "pace": n(p.pace), "phase": n(p.phase),
        "route": p.route.iter().copied().map(at).collect::<Value>(), "metres": n(p.metres), "at": at(p.at), "yaw": n(p.yaw), "sits": p.sits, "beside": p.beside, "mate": p.mate, "hears": p.hears, "lane": at(p.lane), "coat": p.coat })
}
fn place_of(seed: &str, v: &Value) -> people::Place {
    let (kind, id) = (v[0].as_str().unwrap(), v[1].as_str().unwrap().to_owned());
    let (x, z) = if kind == "door" { walks::door_step(&building_by_id(seed, None, &id).unwrap()) } else { (v[2].as_f64().unwrap(), v[3].as_f64().unwrap()) };
    people::Place { inside: kind == "room", building_id: id, x, z, yaw: 0.0, seated: v[4] == 1 }
}
fn solid(seed: &str, edits: Option<&Edits>, x: f64, z: f64, r: f64) -> bool {
    let b = block_of(seed, chunk_of(x), chunk_of(z), edits);
    b.buildings.iter().any(|b| x + r > b.x as f64 && x - r < (b.x + b.w) as f64 && z + r > b.z as f64 && z - r < (b.z + b.d) as f64) || b.props.iter().any(|p| kit::hits(p.part, (p.x as f64, p.z as f64), p.rot, (x, z), r))
}
fn crowd(a: &Args) -> Value {
    let (seed, edits, x, z, density) = (a.s(0), a.edits(1), a.i(2), a.i(3), a.f(4));
    let (mut c, mut out, mut still) = (folk::Crowd::new(), Vec::new(), 0.0);
    for p in list(a.v(5)) {
        let f = |k: &str, or: f64| p[k].as_f64().unwrap_or(or);
        let s = |k: &str| p[k].as_str().unwrap_or("");
        let yes = |k: &str| p[k] == true;
        let (hours, dt, edition, side) = (f("hours", 12.0), f("dt", 0.1), f("edition", 0.0) as i64, f("near", 2.0) as i64);
        let air = folk::Air { fall: p["fall"].as_str().unwrap_or("dry"), kind: p["kind"].as_str().unwrap_or("clear"), hours };
        let near: Vec<_> = (0..side * side).map(|i| (x + i % side, z + i / side)).collect();
        c.visit(&near, |cx, cz| folk::folk_of(seed, &block_of(seed, cx, cz, edits.as_ref().filter(|_| edition > 0)), density, hours), f("seconds", 0.0), air.fall == "rain", &folk::part_of_day(hours).to_string(), edition);
        let mut w = if p["at"].is_array() { spot(&p["at"]) } else { (0.0, 0.0) };
        let who = p["go"].as_u64().and_then(|go| c.people.iter().filter(|a| s("role").is_empty() || a.p.role == s("role")).nth(go as usize % 97).or(c.people.first())).map(|a| a.p.id.clone());
        let news: Vec<_> = list(&p["news"]).iter().map(|v| folk::News { id: v["id"].as_str().unwrap().into(), x: v["x"].as_f64().unwrap(), z: v["z"].as_f64().unwrap(), name: v["name"].as_str().unwrap().into() }).collect();
        for i in 0..f("steps", 20.0) as usize {
            let (mut yaw, mut v) = (f("yaw", 0.0), (0.0, 0.0));
            if let Some(b) = who.as_ref().map(|id| c.people.iter().find(|a| a.p.id == *id).unwrap()) {
                if s("to") == "at" {
                    let d = Some((b.x - w.0).hypot(b.z - w.1)).filter(|d| *d != 0.0).unwrap_or(1.0);
                    v = ((b.x - w.0) / d * f("v", 0.0), (b.z - w.1) / d * f("v", 0.0));
                    w = (w.0 + v.0 * dt, w.1 + v.1 * dt); yaw = v.0.atan2(-v.1);
                } else { let (t, off) = (b.yaw + f("turn", 0.0), f("off", 1.5)); w = (b.x + t.sin() * off, b.z - t.cos() * off); yaw = (b.x - w.0).atan2(-(b.z - w.1)); }
            }
            still = if v != (0.0, 0.0) || yes("walks") { 0.0 } else { still + dt };
            c.step(dt, &folk::Street { at: w, yaw, v, there: p["there"] != false, still, air, solid: &|x, z, r| solid(seed, edits.as_ref(), x, z, r), paved: &|_, _| yes("paved"), news: &news, calm: yes("calm") });
            if p["talk"].is_object() && i % 7 == 3 {
                let t = |k: &str| p["talk"][k].as_str().unwrap_or("");
                let near = c.near(w.0, w.1, 6.0).map(|(a, d)| (a.p.id.clone(), d));
                let id = near.as_ref().map(|a| a.0.clone()).or(who.clone()).unwrap_or("nobody".into());
                out.push(json!(["near", near.map(|(id, d)| json!([id, n(d)])), c.talk(&id, &folk::Facts { air, station: t("station"), way: t("way"), waiting: t("waiting"), place: t("place") })]));
            }
        }
        let mode = |m: folk::Mode| format!("{m:?}").to_lowercase();
        out.push(json!([n(c.clock()), n(c.wing), c.people.iter().map(|a| json!([a.p.id, n(a.x), n(a.z), n(a.yaw), n(a.head), n(a.v), n(a.stride), a.act, mode(a.mode), n(a.umbrella), a.say, a.away.is_finite().then(|| n(a.away)), a.dog.as_ref().map(|g| json!([n(g.x), n(g.z), n(g.yaw), g.sits, g.glad]))])).collect::<Value>(),
            c.birds().iter().map(|b| json!([n(b.x), n(b.y), n(b.z), n(b.yaw), b.wings.map(n), b.peck])).collect::<Value>(), c.talkers(3, 20.0).iter().map(|a| &a.p.id).collect::<Vec<_>>()]));
    }
    Value::from(out)
}
pub fn call(name: &str, a: &Args) -> Value {
    match name {
        "brakes" => {
            let (mut b, mut out, mut t) = (Brakes::default(), Vec::new(), 100.0);
            for (i, s) in list(a.v(5)).iter().enumerate() {
                let dt = s[0].as_f64().unwrap();
                t += dt;
                let v = transit::traffic(a.s(0), a.f(1), a.f(2), 120.0, t, &Streets { closed: &|_, _| false, has_bus: &|_| true, density: a.f(3), held: Some(&b) });
                let who: Vec<_> = list(a.v(4)).iter().map(|w| if w[0] == "car" { let c = &v[w[1].as_u64().unwrap() as usize % v.len()]; (c.x, c.z + w[2].as_f64().unwrap()) } else { (w[0].as_f64().unwrap() + w[2].as_f64().unwrap() * i as f64, w[1].as_f64().unwrap()) }).collect();
                let horns = b.step(dt, &v, if s[1] == true { &who } else { &[] });
                out.push(json!([b.len(), horns.iter().map(|h| &v[*h].id).collect::<Vec<_>>(), v.iter().take(12).map(|c| json!([c.id, n(b.of(&c.id)), n(b.lane(&c.lane))])).collect::<Value>()]));
            }
            Value::from(out)
        }
        "lampRound" => { let r = game::lamp_round(a.s(0), a.i(1)); json!({ "round": r.round, "size": r.size, "burn": r.burn, "start": r.start, "lamps": r.lamps, "way": r.way }) }
        "lampGame" => {
            let mut g = game::Game::start(game::lamp_round(a.s(0), a.i(1)));
            let moves: Vec<String> = a.v(2).as_array().map_or_else(|| g.round.way.iter().map(|d| (*d).to_owned()).collect(), |m| m.iter().map(|d| d.as_str().unwrap().to_owned()).collect());
            moves.iter().map(|d| { g.step(d); json!([g.at, g.left, g.moves, g.won, g.words()]) }).collect()
        }
        "busRide" => way(rides::bus_ride(spot(a.v(0)), spot(a.v(1)))),
        "monorailRide" => way(rides::monorail_ride(a.f(0), a.f(1), a.f(2), a.f(3))),
        "liftRide" => way(rides::lift_ride(spot(a.v(0)), spot(a.v(1)), a.f(2), *a.v(3) == true)),
        "trainRide" => way(rides::train_ride(a.f(0), a.f(1))),
        "tunnel" => json!([rides::tunnel_lamps((a.f(0), a.f(1)), a.f(3), a.f(4)).iter().map(|l| ns(l)).collect::<Value>(), rides::tunnel_parts((a.f(0), a.f(1), a.f(2)), a.f(3), a.f(4)).iter().map(|l| ns(l)).collect::<Value>()]),
        "ridersPlatform" => rides::riders_platform(&spaces::platform_of(a.s(0), None, a.i(1), a.i(2))).parts.iter().map(|p| json!([p.part, n(p.x), n(p.z)])).collect(),
        "recordOf" => {
            let s = a.v(1);
            records::record_of(a.s(0), records::Sources { state: &s["state"], personnel: &s["personnel"], classes: &s["classes"], treasury: &s["treasury"] })
                .map_or(Value::Null, |r| json!({ "id": r.id, "name": r.name, "lines": r.lines.iter().map(|l| json!({ "key": l.key, "label": l.label, "text": l.text })).collect::<Value>(), "unread": r.unread }))
        }
        "budgetLine" => json!(records::budget_line(a.v(0))),
        "scenes" => scenes::scenes_of(a.v(0), a.f(1)).map_or(Value::Null, |s| json!({
            "meetings": s.meetings.iter().map(|m| json!({ "projectId": m.project_id, "project": m.project, "agents": m.agents })).collect::<Value>(), "offices": s.offices.iter().map(|o| json!({ "projectId": o.project_id, "project": o.project, "open": o.open, "agentIds": o.agent_ids })).collect::<Value>(),
            "alerts": { "count": s.alerts.0, "latest": s.alerts.1 }, "memories": s.memories.map(n), "listed": s.listed,
            "usage": { "tokens": n(s.usage.tokens), "tokensIn": n(s.usage.tokens_in), "tokensOut": n(s.usage.tokens_out), "estimated": s.usage.estimated, "tasks": s.usage.tasks, "byAgent": s.usage.by_agent.iter().map(used).collect::<Value>() } })),
        "scenesAt" => {
            let all = directory(a.s(0), None);
            let who = people::people_of(a.v(1), &all, None);
            scenes::scenes_of(a.v(1), a.f(2)).map_or(Value::Null, |s| all.iter().map(|b| (b, scenes::scenes_at(b, &s, &who))).filter(|b| !b.1.is_empty())
                .map(|(b, l)| json!([b.id, l.iter().map(|s| json!({ "kind": s.kind, "on": s.on, "short": s.short, "line": s.line, "rows": s.rows.iter().map(used).collect::<Value>() })).collect::<Value>()])).collect())
        }
        "overlay" => {
            let all = directory(a.s(0), None);
            let (who, pulse) = (people::people_of(a.v(2), &all, None), live::pulse_of(a.v(2), a.v(3), a.v(4)));
            scenes::overlay_of(a.s(1), scenes::scenes_of(a.v(2), a.f(5)).as_ref(), pulse.as_ref(), &who, &all).map_or(Value::Null, |o| json!({ "kind": o.kind, "title": o.title,
                "entries": o.entries.iter().map(|e| json!({ "building": e.building, "color": e.color, "line": e.line })).collect::<Value>(), "legend": o.legend.iter().map(|l| json!({ "color": l.0, "label": l.1 })).collect::<Value>() }))
        }
        "grouped" => list(a.v(0)).iter().map(|v| json!(scenes::grouped(v.as_f64().unwrap_or(0.0)))).collect(),
        "pulseKey" => json!(live::pulse_key(live::pulse_of(a.v(0), a.v(1), a.v(2)).as_ref())),
        "pathOn" => {
            let f: Vec<f64> = list(a.v(3)).iter().filter_map(Value::as_f64).collect();
            let field = f.as_slice().try_into().map_or_else(|_| walks::Field::Around(f[0]), walks::Field::Inside);
            walks::path_on(&|x, z| (x % 7.0 - 3.0).abs() < 1.0 && (z % 5.0 - 2.0).abs() < 1.6, spot(a.v(0)), spot(a.v(1)), a.f(2), field, a.i(4) as usize).map_or(Value::Null, |p| p.into_iter().map(at).collect())
        }
        "walkBetween" => {
            let seed = a.s(0);
            let ground = walks::Ground { building: &|id| building_by_id(seed, None, id), street: &|x, z| solid(seed, None, x, z, 0.4), room: &interior };
            walks::walk_between(&place_of(seed, a.v(1)), &place_of(seed, a.v(2)), &ground).map_or(Value::Null, |l| json!([l.iter().map(|l| json!({ "buildingId": l.room, "points": l.points.iter().copied().map(at).collect::<Value>(), "metres": n(l.metres) })).collect::<Value>(), n(walks::walk_length(&l)),
                ([-1.0, 0.0, 0.5, 3.0, 7.7, 12.0, 19.0, 33.0, 60.0, 1e4].map(|m| { let p = walks::walk_at(&l, m).unwrap(); json!({ "buildingId": p.room, "x": n(p.x), "z": n(p.z), "yaw": n(p.yaw), "done": p.done }) }))]))
        }
        "glb" => {
            let slots: Vec<(&str, &'static str)> = a.v(1).as_object().unwrap().iter().map(|(k, v)| (k.as_str(), &*String::from(v.as_str().unwrap()).leak())).collect();
            let b = glb::part_to_glb(a.s(0), &slots).unwrap();
            json!([b.len(), sha(b)])
        }
        "folk" => { let e = a.edits(1); a.square(2, |(x, z)| { let f = folk::folk_of(a.s(0), &block_of(a.s(0), x, z, e.as_ref()), a.f(5), a.f(6)); json!({ "people": f.people.iter().map(somebody).collect::<Value>(), "flocks": f.flocks.iter().map(|f| json!({ "id": f.id, "x": n(f.x), "z": n(f.z), "count": f.count, "turn": f.turn })).collect::<Value>() }) }) }
        "hours" => list(a.v(0)).iter().map(|h| h.as_f64().unwrap()).map(|h| json!([folk::part_of_day(h), n(folk::out_at(h))])).collect(),
        "wayWords" => list(a.v(0)).iter().map(spot).map(|(x, z)| json!(folk::way_words(x, z))).collect(),
        "crowd" => crowd(a),
        _ => panic!("no replay for {name} of {}", js::stringify(a.v(0))),
    }
}
#[test]
fn a_model_file_of_a_part_nobody_knows_is_refused() { assert_eq!(glb::part_to_glb("nope", &[]), Err("Unknown kit part: nope".into())); }
