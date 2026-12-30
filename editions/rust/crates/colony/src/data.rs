//! The colony map's data and its routes, from the first half of src/ui/colony-map.mjs: twelve districts
//! around the Nexus, what each opens, how they are joined, and the ride between any two of them. It is a
//! way in and a status board: nothing here holds a number about the work.

pub type Point = [f64; 2];
/// `landmark`, `plan` and `bay` are the world design's plan for a district, not a list of working
/// features. What works today is `tool` (label, panel), `more` and `enter` (label, room).
pub struct District { pub id: &'static str, pub n: &'static str, pub name: &'static str, pub short: &'static str, pub at: Point, pub r: f64, pub color: u32, pub ground: u32, pub role: &'static str, pub landmark: &'static str, pub plan: &'static str, pub bay: &'static str, pub tool: Option<(&'static str, &'static str)>, pub more: &'static [(&'static str, &'static str)], pub enter: &'static [(&'static str, &'static str)] }
/// A procedural entrance. Where it leads stays outside the fixed district graph.
pub struct Gate { pub side: &'static str, pub panel: &'static str, pub from: &'static str, pub name: &'static str, pub at: Point }
/// One of the world design's system layers, which the app can switch off.
pub struct Layer { pub id: &'static str, pub n: &'static str, pub name: &'static str, pub note: &'static str }
pub struct Door { pub id: &'static str, pub within: &'static str, pub name: &'static str, pub at: Point, pub color: u32, pub note: &'static str }
pub const DISTRICTS: [District; 12] = [
    District { id: "nexus", n: "01", name: "The Nexus", short: "THE NEXUS", at: [0.0, 8.0], r: 6.0, color: 0x7fe9ff, ground: 0x4b447f,
        role: "Colony administration: AI agents, projects, tasks, approvals and settings.",
        landmark: "Central glass rotunda with the floating cube", plan: "Choose a project, assign a crew, inspect dependencies, approve or stop a run", bay: "Briefing room for project handoffs",
        tool: Some(("Command Mode", "command")), more: &[("Station desktop", "desktop"), ("Executive Headquarters", "hq"), ("Planning Room", "planning"), ("Approval Office", "approvals"), ("Comfort and display", "settings"), ("City Hall", "city")], enter: &[("Atrium", "atrium")] },
    District { id: "mall", n: "02", name: "Infinite Mall", short: "INFINITE MALL", at: [165.0, 162.0], r: 4.5, color: 0xffb86b, ground: 0x8d84b6,
        role: "Plugin stores, themes, sample storefronts and the receipt counter.",
        landmark: "Southeast fountain and dolphin billboard", plan: "Lease fictional storefronts for projects, compare agent templates and inspect tool permissions", bay: "A pop-up studio for the next project",
        tool: Some(("Plugin Store", "market")), more: &[("Sales Floor", "crm"), ("Campaign Desk", "campaigns"), ("Ecosystem Wing", "ecosystem")], enter: &[("Storefront", "shop"), ("Customer Service", "outbox")] },
    District { id: "engineering", n: "03", name: "Engineering District", short: "ENGINEERING", at: [130.0, -85.0], r: 4.2, color: 0x6fb0ff, ground: 0x39456b,
        role: "Developer offices: repositories, checks and the offline test bench.",
        landmark: "Blue lab above the east bridge", plan: "Turn a plan into a change in an isolated workspace, compare revisions and request review", bay: "Pair-programming bench",
        tool: Some(("Engineering Lab", "lab")), more: &[("Web Studio", "web"), ("Employee Office", "office")], enter: &[("Arcade QA", "arcade")] },
    District { id: "archive", n: "04", name: "The Archive", short: "ARCHIVE", at: [-130.0, -85.0], r: 4.2, color: 0xc7a6ff, ground: 0x58507f,
        role: "Colony memory and documents: search, edit, export.",
        landmark: "Northwest stacks behind the luminous book", plan: "Collect approved sources, inspect citations, save decisions and remove outdated memories", bay: "Reading room with a project index",
        tool: Some(("Memory Archive", "memory")), more: &[("Knowledge Library", "library")], enter: &[("Archive", "archive")] },
    District { id: "observatory", n: "05", name: "The Observatory", short: "OBSERVATORY", at: [250.0, -180.0], r: 4.2, color: 0xbcd0ff, ground: 0x3b4468,
        role: "System resources on this device, model usage and costs.",
        landmark: "Northeast telescope and midnight sky", plan: "Compare runs by time, cost and quality using measured data. Mark unavailable readings as unknown", bay: "Benchmark lab with repeatable test sets",
        tool: Some(("Server Room", "server")), more: &[("Treasury", "treasury"), ("Ledger", "ledger"), ("Model Lab", "models"), ("Research Lab", "research"), ("Scout tools", "scout"), ("Station Board", "station")], enter: &[] },
    District { id: "industrial", n: "06", name: "Industrial District", short: "INDUSTRIAL", at: [240.0, 52.0], r: 4.5, color: 0xff9c5a, ground: 0x50443f,
        role: "Automation pipelines: agent workflows, schedules and workflow graphs.",
        landmark: "East loading docks under copper pipes", plan: "Connect triggers, queues, checks, retries and approval steps. Set concurrency and cost limits", bay: "Conveyor desk for reusable workflows",
        tool: Some(("Automation Plant", "automation")), more: &[("Workflows", "workflows"), ("Workflow Graph", "graphs")], enter: &[] },
    District { id: "residential", n: "07", name: "Residential District", short: "RESIDENTIAL", at: [-240.0, 52.0], r: 4.5, color: 0xffd27a, ground: 0x4c6a5c,
        role: "Crew homes and profiles. Crew with nothing open are drawn here unless an off-duty routine has them elsewhere.",
        landmark: "Western pool courtyard and apartments", plan: "Customize avatars and homes, choose mentors, pair reviewers and record team preferences", bay: "Shared kitchen for shift-change conversations",
        tool: Some(("Staff Tower", "staff")), more: &[("Your room", "home"), ("HR Department", "hr"), ("Training Academy", "academy"), ("Crew chat", "chat"), ("Crew Quarters", "crew")], enter: &[("Residences", "residence"), ("Crew Neighborhood", "hood")] },
    District { id: "botanical", n: "08", name: "Botanical District", short: "BOTANICAL", at: [-165.0, 162.0], r: 4.5, color: 0x8ff0b0, ground: 0x47825c,
        role: "Gardens and the colony simulation: stock, moods and factions.",
        landmark: "Southwest glasshouses and indoor rain", plan: "Create quiet rooms, plan the water loop and route scenic walks through a conservatory", bay: "Rain garden with a station lookout",
        tool: Some(("Colony simulation", "colony")), more: &[], enter: &[("Greenhouse", "garden")] },
    District { id: "midnight", n: "09", name: "Midnight District", short: "MIDNIGHT", at: [-335.0, -60.0], r: 4.0, color: 0xff6fd8, ground: 0x262240,
        role: "After-hours work and diagnostics: Night Shift and verified backups.",
        landmark: "West neon cinema and rain-dark arcade", plan: "Inspect genuine failures and review requested access at the incident desk. Follow fictional leads at the ticket booth", bay: "Screening room for replaying a run",
        tool: Some(("Maintenance", "maintenance")), more: &[("Time Machine", "timemachine"), ("Security Center", "security"), ("Midnight Bureau · fiction", "case")], enter: &[("Night Shift desk", "arcade")] },
    District { id: "dreamscape", n: "10", name: "The Dreamscape", short: "DREAMSCAPE", at: [0.0, -195.0], r: 4.5, color: 0xffa6e8, ground: 0xb88fd0,
        role: "Experiments and worldbuilding: furnish and theme the colony.",
        landmark: "North stairway above the pink clouds", plan: "Branch an idea, compare alternative plans and sketch a room before placing it", bay: "Scale-model gallery for proposed wings",
        tool: Some(("Layout Studio", "layout")), more: &[("Media Studio", "studio")], enter: &[] },
    District { id: "backrooms", n: "11", name: "Backrooms Sandbox", short: "BACKROOMS", at: [-250.0, -180.0], r: 4.2, color: 0xf2d36b, ground: 0xb39638,
        role: "The sandbox: generated wings, nooks and construction past the Passage Gate.",
        landmark: "Northwest yellow service maze", plan: "Test candidate tools on disposable data in an isolated environment. Inspect results before adoption", bay: "A reversible trial room",
        tool: None, more: &[], enter: &[("Passage Gate", "passage")] },
    District { id: "hypernet", n: "12", name: "Hypernet Transit Hub", short: "HYPERNET HUB", at: [0.0, 218.0], r: 4.5, color: 0x8fb8ff, ground: 0x36466a,
        role: "Links to other machines and other worlds.",
        landmark: "Southern station and violet train hall", plan: "Change lines, add platforms, inspect authorized workers and route jobs by capacity", bay: "Dispatch room for local and remote workers",
        tool: Some(("Relay Tower", "relay")), more: &[("Communications Center", "comms"), ("World Directory", "worlds"), ("Casebook", "case")], enter: &[("Transit", "transit")] },
];
pub const GATES: [Gate; 4] = [
    Gate { side: "N", panel: "expansion", from: "dreamscape", name: "Skylight Galleries", at: [0.0, -268.0] },
    Gate { side: "E", panel: "expansion", from: "industrial", name: "Freight Annex", at: [348.0, 52.0] },
    Gate { side: "S", panel: "expansion", from: "hypernet", name: "Lower Concourse", at: [100.0, 266.0] },
    Gate { side: "W", panel: "expansion", from: "midnight", name: "After Hours", at: [-402.0, -60.0] },
];
pub const LAYERS: [Layer; 4] = [
    Layer { id: "concourse", n: "L1", name: "Public concourse", note: "The walkways between districts." },
    Layer { id: "transit", n: "L2", name: "Transit", note: "The Violet Loop, the Glass Shuttle and the south lift." },
    Layer { id: "service", n: "L3", name: "Service deck", note: "Water pipes and power conduits under the walkways. Scenery only: they limit no real work." },
    Layer { id: "hidden", n: "L4", name: "Hidden rooms", note: "Rooms off the public map, each behind its own door." },
];
pub const HIDDEN_DOORS: [Door; 2] = [
    Door { id: "dream", within: "dreamscape", name: "Dream door", at: [96.0, -236.0], color: 0xff9ad5, note: "Sketch a layout in the Layout Studio before anything is placed." },
    Door { id: "sandbox", within: "backrooms", name: "Sandbox door", at: [-342.0, -216.0], color: 0xffe27a, note: "The Passage Gate opens generated wings you can walk out of at any time." },
];
/// Wide enough for the west gate's sign, which hangs past the Midnight District: x0, x1, y0, y1.
pub const BOUNDS: [f64; 4] = [-464.0, 414.0, -300.0, 300.0];
pub const COLONY_ZOOM: (f64, f64) = (0.7, 3.2);
/// The route plan, by district number. Each list is a path whose neighbours are joined both ways; a
/// repeated first number closes a loop.
pub const WALK: [&[usize]; 8] = [&[12, 8, 7, 9, 4, 10, 3, 6, 2, 12], &[9, 11, 4], &[6, 5, 3], &[12, 1, 10], &[4, 1, 2], &[3, 1, 7], &[9, 1, 6], &[1, 8]];
pub const RAIL: [&[usize]; 2] = [&[12, 8, 7, 9, 4, 10, 3, 6, 2, 12], &[11, 4, 1, 3, 5]];
pub const LIFT: [&[usize]; 1] = [&[12, 1]];

pub fn district(id: &str) -> Option<&'static District> { DISTRICTS.iter().find(|d| d.id == id) }
pub(crate) fn number_of(id: &str) -> usize { DISTRICTS.iter().position(|d| d.id == id).unwrap_or(usize::MAX) }
type Id = &'static str;

/// What a founder can board: the two rail lines and the south lift, each with its stops in order. A
/// loop's last stop is joined to its first.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Service { Violet, Glass, Lift }
pub const SERVICES: [Service; 3] = [Service::Violet, Service::Glass, Service::Lift];
impl Service {
    fn path(self) -> &'static [usize] { match self { Self::Violet => RAIL[0], Self::Glass => RAIL[1], Self::Lift => LIFT[0] } }
    pub fn from_id(id: &str) -> Option<Self> { SERVICES.into_iter().find(|s| s.id() == id) }
    pub fn id(self) -> &'static str { match self { Self::Violet => "violet", Self::Glass => "glass", Self::Lift => "lift" } }
    pub fn name(self) -> &'static str { match self { Self::Violet => "Violet Loop", Self::Glass => "Glass Shuttle", Self::Lift => "South lift" } }
    pub fn color(self) -> u32 { match self { Self::Violet => 0xb98cff, Self::Glass => 0xd9f6ff, Self::Lift => 0xffd27a } }
    pub fn is_loop(self) -> bool { let p = self.path(); p.len() > 2 && p[0] == p[p.len() - 1] }
    pub fn stops(self) -> Vec<Id> { let p = self.path(); p[..p.len() - usize::from(self.is_loop())].iter().map(|n| DISTRICTS[n - 1].id).collect() }
    fn next_stops(self, id: &str) -> Vec<Id> {
        let (stops, n) = (self.stops(), self.stops().len());
        let Some(i) = stops.iter().position(|s| *s == id) else { return vec![] };
        let mut out = vec![];
        if i + 1 < n { out.push(stops[i + 1]); } else if self.is_loop() { out.push(stops[0]); }
        if i > 0 { out.push(stops[i - 1]); } else if self.is_loop() { out.push(stops[n - 1]); }
        if out.len() == 2 && out[0] == out[1] { out.pop(); }
        out.retain(|x| *x != id);
        out
    }
}
pub fn services_at(id: &str) -> Vec<Service> { SERVICES.into_iter().filter(|s| s.stops().contains(&id)).collect() }
/// An interchange is a stop where two services meet.
pub fn is_interchange(id: &str) -> bool { services_at(id).len() > 1 }
/// The stops a train would reach after going from a to b, in order, until the line ends or the loop comes round.
fn onward(s: Service, a: &str, b: &str) -> Vec<Id> {
    let stops = s.stops();
    let n = stops.len() as i64;
    let at = |id| stops.iter().position(|x| *x == id).unwrap_or(0) as i64;
    let (ia, ib) = (at(a), at(b));
    let step = if ib == (ia + 1) % n && (s.is_loop() || ib > ia) { 1 } else { -1 };
    let (mut i, mut out) = (ib + step, vec![]);
    for _ in 0..n - 2 {
        if !s.is_loop() && (i < 0 || i >= n) { break; }
        out.push(stops[i.rem_euclid(n) as usize]);
        i += step;
    }
    out
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Leg { pub service: Service, /** From the boarding stop to the last stop on this service. */ pub stops: Vec<Id> }
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Meets { Change(Service), Pass, Arrive, /** That many stops after the ride's end. */ Beyond(usize) }
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ride { pub from: Id, pub to: Id, pub legs: Vec<Leg>, pub path: Vec<Id>, /** The first interchange after boarding; none when the line ends first. */ pub interchange: Option<(Id, Meets)> }
impl Ride { pub fn stops(&self) -> usize { self.path.len() - 1 } pub fn changes(&self) -> usize { self.legs.len() - 1 } }
/// The ride with the fewest stops, and among those the fewest changes. None for no ride: the same
/// district, or one that is not on the map.
pub fn plan_ride(from: &str, to: &str) -> Option<Ride> {
    let (start, end) = (district(from)?.id, district(to)?.id);
    if start == end { return None; }
    // A place is a stop on a service. The lists keep the original's order, which decides between equal rides.
    type Key = (Id, Service);
    struct Best { key: Key, cost: u32, prev: Option<Key> }
    let mut best: Vec<Best> = services_at(start).into_iter().map(|s| Best { key: (start, s), cost: 0, prev: None }).collect();
    let mut queue: Vec<Key> = best.iter().map(|b| b.key).collect();
    let find = |best: &[Best], key: Key| best.iter().position(|b| b.key == key);
    while !queue.is_empty() {
        queue.sort_by_key(|k| find(&best, *k).map_or(u32::MAX, |i| best[i].cost));
        let key = queue.remove(0);
        let cost = find(&best, key).map_or(0, |i| best[i].cost);
        let moves = key.1.next_stops(key.0).into_iter().map(|n| ((n, key.1), 100)).chain(services_at(key.0).into_iter().filter(|s| *s != key.1).map(|s| ((key.0, s), 1)));
        for (next, more) in moves {
            match find(&best, next) {
                Some(i) if best[i].cost <= cost + more => continue,
                Some(i) => best[i] = Best { key: next, cost: cost + more, prev: Some(key) },
                None => best.push(Best { key: next, cost: cost + more, prev: Some(key) }),
            }
            if !queue.contains(&next) { queue.push(next); }
        }
    }
    let mut at = services_at(end).into_iter().filter_map(|s| find(&best, (end, s))).min_by_key(|i| best[*i].cost);
    let mut trail = vec![];
    while let Some(i) = at { trail.insert(0, best[i].key); at = best[i].prev.and_then(|k| find(&best, k)); }
    let mut legs: Vec<Leg> = vec![];
    for (id, service) in trail {
        match legs.last_mut() {
            Some(l) if l.service == service => if l.stops.last() != Some(&id) { l.stops.push(id); },
            _ => legs.push(Leg { service, stops: vec![id] }),
        }
    }
    legs.retain(|l| l.stops.len() > 1);
    let path: Vec<Id> = std::iter::once(start).chain(legs.iter().flat_map(|l| l.stops[1..].iter().copied())).collect();
    let mut interchange = path.iter().enumerate().skip(1).find(|(_, id)| is_interchange(id)).map(|(i, id)| {
        let next = legs.iter().position(|l| l.stops.last() == Some(id)).and_then(|k| legs.get(k + 1));
        (*id, if i == path.len() - 1 { Meets::Arrive } else { next.map_or(Meets::Pass, |l| Meets::Change(l.service)) })
    });
    if interchange.is_none() {
        let last = legs.last()?;
        let n = last.stops.len();
        interchange = onward(last.service, last.stops[n - 2], last.stops[n - 1]).into_iter().enumerate().find(|(_, id)| is_interchange(id)).map(|(i, id)| (id, Meets::Beyond(i + 1)));
    }
    Some(Ride { from: start, to: end, legs, path, interchange })
}
fn stop_name(id: &str) -> String { district(id).map_or(String::new(), |d| format!("{} {}", d.n, d.name)) }
fn plural(n: usize, word: &str) -> String { format!("{n} {word}{}", if n == 1 { "" } else { "s" }) }
/// What the boarding card says before anyone boards.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RideCard { pub destination: String, pub first: String, pub legs: Vec<String>, pub interchange: String, pub total: String }
pub fn ride_card(plan: &Ride) -> RideCard {
    let legs = plan.legs.iter().map(|l| {
        let n = l.stops.len() - 1;
        let mid: Vec<String> = l.stops[1..n].iter().map(|s| stop_name(s)).collect();
        format!("{} from {} to {} ({}{})", l.service.name(), stop_name(l.stops[0]), stop_name(l.stops[n]), plural(n, "stop"), if mid.is_empty() { String::new() } else { format!(", passing {}", mid.join(", ")) })
    }).collect();
    let last = plan.legs[plan.legs.len() - 1].service;
    let interchange = match plan.interchange {
        None => format!("No interchange ahead: {} is the end of the {}.", stop_name(plan.to), last.name()),
        Some((id, meets)) => {
            let leg = |f: &dyn Fn(&Leg) -> bool| plan.legs.iter().find(|l| f(l)).map_or(last, |l| l.service);
            let riding = match meets { Meets::Change(_) => leg(&|l| l.stops.last() == Some(&id)), Meets::Pass => leg(&|l| l.stops[1..l.stops.len() - 1].contains(&id)), _ => last };
            let others = services_at(id).into_iter().filter(|s| *s != riding).map(|s| format!("the {}", s.name())).collect::<Vec<_>>().join(" and ");
            format!("Next interchange: {}{}", stop_name(id), match meets {
                Meets::Change(to) => format!(", where you change to the {}.", to.name()),
                Meets::Arrive => format!(", your stop. You can change there for {others}."),
                Meets::Pass => format!(", which this ride passes. You could change there for {others}."),
                Meets::Beyond(after) => format!(", {} after yours on the {}.", plural(after, "stop"), riding.name()),
            })
        }
    };
    RideCard { destination: format!("Destination: {}", stop_name(plan.to)), first: format!("Board the {} at {}.", plan.legs[0].service.name(), stop_name(plan.from)), legs, interchange,
        total: format!("{}, {}.", plural(plan.stops(), "stop"), if plan.changes() > 0 { plural(plan.changes(), "change") } else { "no changes".into() }) }
}
/// The distinct two-way links of a list of paths, as pairs of district ids, the lower number first.
pub fn links(paths: &[&[usize]]) -> Vec<(Id, Id)> {
    let mut out: Vec<(Id, Id)> = vec![];
    for w in paths.iter().flat_map(|p| p.windows(2)) {
        let link = (DISTRICTS[w[0].min(w[1]) - 1].id, DISTRICTS[w[0].max(w[1]) - 1].id);
        if w[0] != w[1] && !out.contains(&link) { out.push(link); }
    }
    out
}
/// The concourse: every walking link is a skybridge.
pub fn bridges() -> Vec<(Id, Id)> { links(&WALK) }
/// Every district reachable over the given links, with how many links away it is, in the order found.
/// `closed` is a link to leave out.
pub fn reach(from: Id, pairs: &[(Id, Id)], closed: Option<(&str, &str)>) -> Vec<(Id, usize)> {
    let shut = |a: &str, b: &str| closed.is_some_and(|(p, q)| (a == p && b == q) || (a == q && b == p));
    let mut seen = vec![(from, 0)];
    let mut i = 0;
    while i < seen.len() {
        let (at, far) = seen[i];
        for &(a, b) in pairs {
            let next = if a == at { b } else if b == at { a } else { continue };
            if !seen.iter().any(|s| s.0 == next) && !shut(a, b) { seen.push((next, far + 1)); }
        }
        i += 1;
    }
    seen
}
/// What leaves a district: its walking links, the rail lines that stop there with their next stops, the
/// lift, and its expansion gate if it has one.
pub struct Routes { pub walk: Vec<Id>, pub rail: Vec<(Service, Vec<Id>)>, pub lift: Vec<Id>, pub gate: Option<&'static Gate> }
pub fn routes_from(id: &str) -> Routes {
    let next = |paths: &[&[usize]]| -> Vec<Id> { links(paths).into_iter().filter_map(|(a, b)| if a == id { Some(b) } else if b == id { Some(a) } else { None }).collect() };
    Routes { walk: next(&WALK), rail: [Service::Violet, Service::Glass].into_iter().map(|s| (s, next(&[s.path()]))).filter(|r| !r.1.is_empty()).collect(), lift: next(&LIFT), gate: GATES.iter().find(|g| g.from == id) }
}

/// A crew member as the app recorded them. `off_duty` is the district the off-duty routine, a
/// simulation, has them in.
#[derive(Clone, Debug, Default)]
pub struct Member { pub id: String, pub label: String, pub role: String, pub status: String, pub agent: bool, pub profession: String, pub color: Option<String>, pub off_duty: Option<String> }
fn workplace(role: &str) -> Option<Id> { Some(match role { "Coordinator" => "nexus", "Builder" => "engineering", "Reviewer" => "midnight", "Researcher" => "archive", _ => return None }) }
fn agent_place(profession: &str) -> Option<Id> { Some(match profession { "Architect" => "nexus", "Engineer" => "engineering", "Oracle" => "observatory", "Sentinel" => "midnight", "Archivist" => "archive", "Caretaker" => "botanical", _ => return None }) }
/// Where a crew member is drawn. A drawing convention over recorded state: someone with nothing open is
/// at home, or wherever the off-duty routine has them; an agent waiting for an approval waits at the
/// Nexus; anyone else stands in the district of their profession or role.
pub fn district_of(m: &Member) -> Id {
    if m.status.is_empty() || m.status == "idle" { return m.off_duty.as_deref().and_then(district).map_or("residential", |d| d.id); }
    if m.agent { return if m.status == "review" { "nexus" } else { agent_place(&m.profession).or_else(|| workplace(&m.role)).unwrap_or("nexus") }; }
    workplace(&m.role).unwrap_or("nexus")
}
/// The district an arrow key moves the selection to: the nearest one mostly in that direction.
pub fn neighbour(id: &str, dx: f64, dy: f64) -> Id {
    let Some(from) = district(id) else { return DISTRICTS[0].id };
    let (mut best, mut score) = (from, f64::INFINITY);
    for d in DISTRICTS.iter().filter(|d| d.id != from.id) {
        let (x, y) = (d.at[0] - from.at[0], d.at[1] - from.at[1]);
        let (along, across) = (x * dx + y * dy, (x * dy - y * dx).abs());
        if along <= 12.0 { continue; }
        let s = along + across * 1.9;
        if s < score { score = s; best = d; }
    }
    best.id
}
/// Figures drawn on one island; the rest are a number.
pub const PAWN_MAX: usize = 6;
/// The mark over a crew member's head, for a recorded state that has one.
pub fn pawn_badge(status: &str) -> Option<u32> { Some(match status { "active" => 0x9ff0b8, "blocked" => 0xff8f8f, "review" => 0xffd69f, "queued" => 0xb9b2d6, _ => return None }) }
/// `#rrggbb`, and nothing shorter or longer.
pub fn hex_color(s: &str) -> Option<u32> { s.strip_prefix('#').filter(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit())).and_then(|h| u32::from_str_radix(h, 16).ok()) }
pub fn crew_tone(m: &Member) -> u32 { m.color.as_deref().and_then(hex_color).unwrap_or(match m.role.as_str() { "Coordinator" => 0xc98a5a, "Builder" => 0x5a86c9, "Reviewer" => 0xb85a7a, "Researcher" => 0x5aa87a, _ => 0x8f86c9 }) }
pub fn crew_title(m: &Member) -> String { format!("{}{} · {}", m.label, if m.agent { " · AI agent" } else { "" }, if m.status.is_empty() { "idle" } else { &m.status }) }
