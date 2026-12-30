//! Provider settings and model calls. No adapter ever falls back to another provider, and a failure
//! is reported as a failure. Rust counterpart of `src/harness/providers.js`. The scripted provider
//! runs here and is always labelled as not AI. The network providers have not been moved yet: their
//! settings are checked and kept as the original keeps them, and a call to one is refused.
use crate::pattern::Pattern;
use liminal_base::{fail, js, json, Fail, Map, Res, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock};

/// Every kind, what it is called, and the settings it takes.
const KINDS: &[(&str, &str, &[&str])] = &[
    ("ollama", "Ollama (local)", &["kind", "model", "endpoint"]),
    ("magnitude", "Magnitude (local)", &["kind", "model"]),
    ("openai-compatible", "OpenAI-compatible (llama.cpp, LM Studio, OpenRouter, OpenAI)", &["kind", "model", "endpoint", "keyEnv", "remote"]),
    ("claude-code", "Claude Code (your own sign-in)", &["kind", "model"]),
    ("scripted", "Scripted (not AI)", &["kind", "script"]),
    ("worker", "On a worker machine (Relay Tower)", &["kind", "worker", "provider"]),
];
/// What a worker machine may run: models on that machine only, never a URL the coordinator chose.
const ON_WORKER: &[&str] = &["ollama", "claude-code", "scripted"];
const MAX_SCRIPT: usize = 50;

struct Rules { uuid: Pattern, model: Pattern, key: Pattern, claude: Pattern, local: Pattern, cloud: Pattern }
static RULES: LazyLock<Rules> = LazyLock::new(|| Rules {
    uuid: Pattern::new("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"),
    model: Pattern::new(r"^[A-Za-z0-9][A-Za-z0-9._:\/@+-]{0,127}$"), key: Pattern::new("^[A-Z][A-Z0-9_]{1,63}$"), claude: Pattern::any_case(r"^[a-z0-9][a-z0-9.\-[\]]{0,63}$"),
    local: Pattern::new(r"^(?:[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}\/){0,2}[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}:[a-zA-Z0-9][a-zA-Z0-9._-]{0,50}$"), cloud: Pattern::any_case(r"(?:^|[-_.:\/])(?:cloud|remote)(?:$|[-_.:\/])"),
});
/// `String(v)`.
fn string(v: &Value) -> String {
    match v {
        Value::Null => "null".into(), Value::String(s) => s.clone(), Value::Object(_) => "[object Object]".into(),
        Value::Array(a) => a.iter().map(|v| if v.is_null() { String::new() } else { string(v) }).collect::<Vec<_>>().join(","),
        v => js::stringify(v),
    }
}
/// `String(v || '')`.
fn or_empty(v: &Value) -> String { if js_true(v) { string(v) } else { String::new() } }
pub(crate) fn js_true(v: &Value) -> bool { !(v.is_null() || *v == false || v.as_f64() == Some(0.0) || v == "") }

/// The address of an endpoint, and whether it is this computer. Narrower than a browser's reading: a
/// host is a plain name, four plain numbers or [::1], and any other spelling is refused.
pub fn endpoint_url(raw: &str, remote: bool) -> Res<(String, bool)> {
    const ASK: &str = "Enter the endpoint as a URL, for example http://127.0.0.1:8080/v1";
    let Some((scheme, rest)) = js::trim(raw).split_once(':') else { fail!("{ASK}") };
    let scheme = scheme.to_ascii_lowercase();
    if scheme.is_empty() || !scheme.starts_with(|c: char| c.is_ascii_alphabetic()) || !scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+-.".contains(c)) { fail!("{ASK}"); }
    if scheme != "http" && scheme != "https" {
        if rest.starts_with("//") && rest[2..].split(['/', '?', '#']).next().is_some_and(|a| a.contains('@')) { fail!("Put no user name or password in the endpoint URL; use a key variable instead."); }
        if rest.contains(['?', '#']) { fail!("The endpoint URL takes no query or fragment."); }
        fail!("The endpoint must be http or https.");
    }
    let rest = rest.trim_start_matches(['/', '\\']);
    let cut = rest.find(['/', '\\', '?', '#']).unwrap_or(rest.len());
    let (authority, tail) = rest.split_at(cut);
    let host = authority.rsplit_once('@').map_or(authority, |(_, h)| h).to_ascii_lowercase();
    let (name, port) = match host.rsplit_once(':') { Some((n, p)) if !p.contains(']') => (n.to_owned(), p.to_owned()), _ => (host, String::new()) };
    let labels: Vec<&str> = name.strip_suffix('.').unwrap_or(&name).split('.').collect();
    let numeric = labels.last().is_some_and(|l| l.starts_with(|c: char| c.is_ascii_digit()));
    let plain = name == "[::1]" || if numeric { labels.len() == 4 && labels.iter().all(|l| l.parse::<u8>().is_ok_and(|n| n.to_string() == *l)) } else { labels.iter().all(|l| !l.is_empty() && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')) };
    let port = if port.is_empty() { None } else { match port.parse::<u16>() { Ok(n) if port.chars().all(|c| c.is_ascii_digit()) => Some(n), _ => fail!("{ASK}") } };
    if !plain { fail!("{ASK}"); }
    if authority.rsplit_once('@').is_some_and(|(who, _)| !who.is_empty() && who != ":") { fail!("Put no user name or password in the endpoint URL; use a key variable instead."); }
    let (path, extra) = tail.split_at(tail.find(['?', '#']).unwrap_or(tail.len()));
    if !extra.trim_start_matches(['?', '#']).is_empty() { fail!("The endpoint URL takes no query or fragment."); }
    let here = ["127.0.0.1", "localhost", "[::1]"].contains(&name.as_str());
    if scheme == "http" && !here { fail!("Plain http is only allowed for this computer (127.0.0.1). Use https for a remote endpoint."); }
    if !here && !remote { fail!("This endpoint is on another machine. Turn on \"allow remote endpoint\" to use it."); }
    let mut parts: Vec<String> = Vec::new();
    for p in path.replace('\\', "/").split('/').skip(1) {
        match p.to_ascii_lowercase().replace("%2e", ".").as_str() {
            "." => {}
            ".." => { parts.pop(); }
            _ => parts.push(p.bytes().map(|b| if b > b' ' && b < 0x7f && !b"\"<>`{}".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()),
        }
    }
    let port = port.filter(|p| *p != if scheme == "http" { 80 } else { 443 }).map_or(String::new(), |p| format!(":{p}"));
    let path = parts.iter().map(|p| format!("/{p}")).collect::<String>();
    Ok((format!("{scheme}://{name}{port}{}", path.trim_end_matches('/')), here))
}

/// Checks a stored provider setting and returns a clean copy. A key is never part of it: only the
/// name of the environment variable that holds one.
pub fn validate(config: &Value) -> Res<Value> {
    let Value::Object(given) = config else { fail!("Choose a provider.") };
    let get = |k: &str| given.get(k).unwrap_or(&Value::Null);
    let Some((kind, _, allowed)) = KINDS.iter().find(|k| get("kind") == k.0) else { fail!("Choose a provider: {}.", KINDS.iter().map(|k| k.0).collect::<Vec<_>>().join(", ")) };
    if let Some(k) = given.keys().find(|k| !allowed.contains(&k.as_str())) { fail!("A {kind} provider takes no \"{k}\" setting."); }
    let r = &*RULES;
    let model = js::trim(&or_empty(get("model"))).to_owned();
    match *kind {
        "worker" => {
            let worker = Some(get("worker")).filter(|w| !w.is_null() && **w != "").map(string);
            if worker.as_ref().is_some_and(|w| !r.uuid.test(w)) { fail!("Choose an enrolled worker, or any worker."); }
            let inner = get("provider");
            if !inner["kind"].as_str().is_some_and(|k| ON_WORKER.contains(&k)) { fail!("A worker runs Ollama, Claude Code or the scripted demo on its own machine."); }
            // A worker always uses its own Ollama, so no endpoint is kept.
            let provider = if inner["kind"] == "ollama" { validate(&json!({ "kind": "ollama", "model": inner["model"] }))? } else { validate(inner)? };
            Ok(json!({ "kind": kind, "worker": worker, "provider": provider }))
        }
        "ollama" => {
            let model = if !model.is_empty() && !model.contains(':') { model + ":latest" } else { model };
            if !r.local.test(&model) || model.contains("..") || r.cloud.test(&model) { fail!("Choose a local Ollama model such as qwen3:8b. Cloud models are not used."); }
            let raw = if js_true(get("endpoint")) { string(get("endpoint")) } else { "http://127.0.0.1:11434".into() };
            let (endpoint, here) = endpoint_url(&raw, false)?;
            if !here { fail!("Ollama is only used on this computer (127.0.0.1)."); }
            Ok(json!({ "kind": kind, "model": model, "endpoint": endpoint }))
        }
        "magnitude" => {
            if !r.model.test(&model) || model.contains("://") || model.contains("..") { fail!("Enter the exact downloaded Magnitude model ID."); }
            Ok(json!({ "kind": kind, "model": model }))
        }
        "openai-compatible" => {
            if !r.model.test(&model) { fail!("Enter the model name the endpoint expects."); }
            let (endpoint, here) = endpoint_url(&or_empty(get("endpoint")), *get("remote") == true)?;
            let key = Some(get("keyEnv")).filter(|w| !w.is_null() && **w != "").map(string);
            if key.as_ref().is_some_and(|k| !r.key.test(k)) { fail!("The key variable must be an environment variable name such as OPENROUTER_API_KEY."); }
            if !here && key.is_none() { fail!("A remote endpoint needs the name of the environment variable that holds its key."); }
            Ok(json!({ "kind": kind, "model": model, "endpoint": endpoint, "keyEnv": key, "remote": !here }))
        }
        "claude-code" => {
            let model = if get("model").is_null() { String::new() } else { js::trim(&string(get("model"))).to_owned() };
            if !model.is_empty() && !r.claude.test(&model) { fail!("Enter a Claude Code model name such as sonnet, or leave it blank."); }
            Ok(json!({ "kind": kind, "model": model }))
        }
        _ => {
            let Some(script) = get("script").as_array().filter(|s| (1..=MAX_SCRIPT).contains(&s.len())) else { fail!("A scripted provider needs 1–{MAX_SCRIPT} turns.") };
            let turns = script.iter().map(|turn| {
                // As the original has it, a list with nothing in it passes for a turn that says nothing.
                let (say, tool) = match turn {
                    Value::Object(t) if t.keys().all(|k| k == "say" || k == "tool") => (&turn["say"], &turn["tool"]),
                    Value::Array(t) if t.is_empty() => (&Value::Null, &Value::Null),
                    _ => fail!("Each scripted turn has only \"say\" and \"tool\"."),
                };
                let say = if say.is_null() { String::new() } else { js::head(&string(say), 2000).to_owned() };
                if tool.is_null() { return Ok(json!({ "say": say })); }
                if !tool["name"].is_string() || !(tool["arguments"].is_object() || tool["arguments"].is_array()) { fail!("A scripted tool turn needs a name and arguments."); }
                Ok(json!({ "say": say, "tool": { "name": tool["name"], "arguments": tool["arguments"] } }))
            }).collect::<Res<Vec<Value>>>()?;
            Ok(json!({ "kind": kind, "script": turns }))
        }
    }
}

fn kind(c: &Value) -> &str { c["kind"].as_str().unwrap_or("") }
pub fn label(c: &Value) -> String {
    let model = c["model"].as_str().unwrap_or("");
    match kind(c) {
        "worker" => format!("{} on {}", label(&c["provider"]), c["worker"].as_str().map_or("any worker".into(), |w| format!("worker {}", js::head(w, 8)))),
        "scripted" => "scripted (not AI)".into(),
        "claude-code" => format!("Claude Code {}", if model.is_empty() { "default" } else { model }),
        k => format!("{k} {model}"),
    }
}
/// The provider that actually answers: for a worker, the one it runs.
pub fn base(c: &Value) -> &Value { if kind(c) == "worker" { &c["provider"] } else { c } }
pub fn is_scripted(c: &Value) -> bool { kind(base(c)) == "scripted" }
/// About how many tokens a text takes: a quarter of its bytes.
pub fn estimate(text: &str) -> i64 { text.len().div_ceil(4) as i64 }

/// Stops the work of a runner, from any thread. Clones share it.
#[derive(Clone, Default)]
pub struct Stop(Arc<AtomicBool>);
impl Stop {
    pub fn stop(&self) { self.0.store(true, Ordering::SeqCst); }
    pub(crate) fn reset(&self) { self.0.store(false, Ordering::SeqCst); }
    pub fn stopped(&self) -> bool { self.0.load(Ordering::SeqCst) }
}
/// One tool a model asked for. No arguments means that they were not valid JSON.
#[derive(Clone, Debug)]
pub struct Asked { pub id: String, pub name: String, pub arguments: Option<Value> }
#[derive(Clone, Copy, Debug, Default)]
pub struct Tokens { pub input: i64, pub output: i64, pub estimated: bool }
#[derive(Clone, Debug, Default)]
pub struct Reply { pub text: String, pub calls: Vec<Asked>, pub model: String, pub usage: Tokens, pub truncated: bool, pub protocol_error: Option<String> }
/// `unreachable` is a model that could not be asked at all; only then may a fallback be tried.
#[derive(Clone, Debug)]
pub struct Trouble { pub text: String, pub unreachable: bool, pub aborted: bool }
impl From<Fail> for Trouble { fn from(e: Fail) -> Self { Self { text: e.0, unreachable: false, aborted: false } } }
impl Trouble { pub fn stopped() -> Self { Self { text: "Stopped.".into(), unreachable: false, aborted: true } } }

/// What a model is asked. The tools are the ones the agent may use at its level.
pub struct Request<'a> { pub config: &'a Value, pub messages: &'a [Value], pub tools: &'a [Value], pub stop: &'a Stop, pub timeout_ms: i64, pub max_output_tokens: Option<i64> }

pub fn chat(r: &Request<'_>) -> Result<Reply, Trouble> {
    match kind(r.config) {
        "scripted" => scripted(r),
        "worker" => Err(Fail::new("A worker provider is run through the Relay Tower, not on this computer.").into()),
        k => Err(Fail(format!("{} has not been moved to the native edition yet, so nothing was sent to it. Use the scripted demo here, or run this agent in the desktop edition.", KINDS.iter().find(|x| x.0 == k).map_or(k, |x| x.1))).into()),
    }
}
/// Replays a fixed script: one turn per model step. Every task that uses it is marked scripted.
fn scripted(r: &Request<'_>) -> Result<Reply, Trouble> {
    if r.stop.stopped() { return Err(Trouble::stopped()); }
    let turn = r.messages.iter().filter(|m| m["role"] == "assistant").count();
    let reply = Reply { model: "script".into(), ..Reply::default() };
    let Some(turn) = r.config["script"].get(turn) else { return Ok(Reply { text: "The script has ended.".into(), ..reply }) };
    let calls = turn["tool"]["name"].as_str().map(|name| Asked { id: "call_0".into(), name: name.into(), arguments: Some(turn["tool"]["arguments"].clone()) });
    Ok(Reply { text: turn["say"].as_str().unwrap_or("").into(), calls: calls.into_iter().collect(), ..reply })
}
/// Every kind and what it is called, for a list to choose from.
pub fn kinds() -> Value { Value::Object(KINDS.iter().map(|k| (k.0.into(), k.1.into())).collect::<Map<_, _>>()) }
