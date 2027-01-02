//! Provider settings and model calls. No adapter ever falls back to another provider, and a failure
//! is reported as a failure. Rust counterpart of `src/harness/providers.js`. The scripted provider is
//! always labelled as not AI. Ollama and OpenAI-compatible endpoints are asked over HTTP. Magnitude
//! and Claude Code have not been moved yet: their settings are checked and kept as the original keeps
//! them, and a call to one is refused.
use crate::http::{self, origin, Ask, Miss};
use crate::net_log;
use crate::pattern::Pattern;
use liminal_base::{fail, js, json, Fail, Map, Res, Value};
use std::time::Duration;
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
pub(crate) const ON_WORKER: &[&str] = &["ollama", "claude-code", "scripted"];
const MAX_SCRIPT: usize = 50;

struct Rules { uuid: Pattern, model: Pattern, key: Pattern, claude: Pattern, local: Pattern, cloud: Pattern }
static RULES: LazyLock<Rules> = LazyLock::new(|| Rules {
    uuid: Pattern::new("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"),
    model: Pattern::new(r"^[A-Za-z0-9][A-Za-z0-9._:\/@+-]{0,127}$"), key: Pattern::new("^[A-Z][A-Z0-9_]{1,63}$"), claude: Pattern::any_case(r"^[a-z0-9][a-z0-9.\-[\]]{0,63}$"),
    local: Pattern::new(r"^(?:[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}\/){0,2}[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}:[a-zA-Z0-9][a-zA-Z0-9._-]{0,50}$"), cloud: Pattern::any_case(r"(?:^|[-_.:\/])(?:cloud|remote)(?:$|[-_.:\/])"),
});
/// The name of a model of this computer, with its tag, and of no cloud route.
pub fn local_tag(name: &str) -> bool { RULES.local.test(name) && !name.contains("..") && !RULES.cloud.test(name) }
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
            if !local_tag(&model) { fail!("Choose a local Ollama model such as qwen3:8b. Cloud models are not used."); }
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
/// Whether this edition can ask this model itself. The other settings are kept and refused.
pub fn askable(c: &Value) -> bool { matches!(kind(c), "scripted" | "ollama" | "openai-compatible") }
pub fn is_scripted(c: &Value) -> bool { kind(base(c)) == "scripted" }
/// About how many tokens a text takes: a quarter of its bytes.
pub fn estimate(text: &str) -> i64 { text.len().div_ceil(4) as i64 }

/// Stops the work of a runner, from any thread. Clones share it.
#[derive(Clone, Default)]
pub struct Stop(Arc<AtomicBool>, Option<Arc<AtomicBool>>);
impl Stop {
    pub fn stop(&self) { self.0.store(true, Ordering::SeqCst); }
    pub(crate) fn reset(&self) { self.0.store(false, Ordering::SeqCst); }
    pub fn stopped(&self) -> bool { self.0.load(Ordering::SeqCst) || self.1.as_ref().is_some_and(|a| a.load(Ordering::SeqCst)) }
    /// One for a part of the work: it stops alone, or with the whole.
    pub(crate) fn part(&self) -> Self { Self(Arc::default(), Some(self.0.clone())) }
}
/// Where the value of a key's variable is read: this process's environment, or a list a test gives.
#[derive(Clone, Default)]
pub enum Keys { #[default] Environment, Given(Arc<Map<String, Value>>) }
impl Keys {
    /// An empty variable counts as none.
    fn get(&self, name: &str) -> Option<String> {
        match self { Keys::Environment => std::env::var(name).ok(), Keys::Given(l) => l.get(name).and_then(Value::as_str).map(Into::into) }.filter(|v| !v.is_empty())
    }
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
pub struct Request<'a> { pub config: &'a Value, pub messages: &'a [Value], pub tools: &'a [Value], pub stop: &'a Stop, pub timeout_ms: i64, pub max_output_tokens: Option<i64>, pub keys: &'a Keys }

pub fn chat(r: &Request<'_>) -> Result<Reply, Trouble> {
    match kind(r.config) {
        "scripted" => scripted(r),
        "ollama" => ollama(r),
        "openai-compatible" => openai(r),
        "worker" => Err(Fail::new("A worker provider is run through the Relay Tower, not on this computer.").into()),
        k => Err(Fail(format!("{} has not been moved to the native edition yet, so nothing was sent to it. Use the scripted demo here, or run this agent in the desktop edition.", KINDS.iter().find(|x| x.0 == k).map_or(k, |x| x.1))).into()),
    }
}

const MAX_RESPONSE: usize = 1024 * 1024;
/// Ollama silently cuts a conversation longer than its context, so each request asks for one that
/// fits. The sizes double, because a different size makes Ollama load the model again.
const CONTEXT: std::ops::RangeInclusive<i64> = 4096..=131_072;
const MARGIN: f64 = 1.3; // the estimate counts bytes, and code or Chinese text takes more tokens than it says
const REPLY_ROOM: i64 = 2048; // left for the reply when the task sets no cap on it
fn context_size(tokens: f64) -> i64 { let mut n = *CONTEXT.start(); while (n as f64) < tokens && n < *CONTEXT.end() { n *= 2; } n }

fn away(text: String) -> Trouble { Trouble { text, unreachable: true, aborted: false } }
fn wrong(text: String) -> Trouble { Fail(text).into() }
/// The header that carries a key, or nothing when a header cannot carry it. Latin-1, as `fetch` sends it.
fn bearer(key: &str) -> Option<Vec<u8>> {
    format!("Bearer {key}").trim_matches(['\t', '\n', '\r', ' ']).chars().map(|c| u8::try_from(u32::from(c)).ok().filter(|b| matches!(b, b'\t' | b' '..=b'~' | 0x80..))).collect()
}
/// Reaches one address of a model, and says in the connection log that it did.
fn reach<'a>(to: &str, method: &str, headers: &[(&str, Option<Vec<u8>>)], body: Option<&str>, timeout: Duration, stop: &'a Stop, by: &str) -> Result<http::Answer<'a>, Miss> {
    net_log::sent(to, "model", by, || {
        let Some(headers) = headers.iter().map(|(k, v)| v.clone().map(|v| (*k, v))).collect::<Option<Vec<_>>>() else { return Err(Miss::Failed("ERROR")) };
        http::send(&Ask { url: to, method, headers: &headers, body, timeout }, stop)
    })
}
/// Sends one question and reads its JSON answer. A redirect is never followed: the task's text goes
/// to the address the owner set and no other. Only a model that could not be reached at all, or a
/// service that says it is unavailable, is `unreachable`; anything else is a setting to fix.
fn post(r: &Request<'_>, to: &str, body: &Value, key: Option<&str>, name: &str) -> Result<Value, Trouble> {
    let seconds = js::round(r.timeout_ms as f64 / 1000.0);
    let mut headers = vec![("content-type", Some(b"application/json".to_vec()))];
    if let Some(k) = key { headers.push(("authorization", bearer(k))); }
    let body = js::stringify(body);
    let timeout = Duration::from_millis(r.timeout_ms.max(0).unsigned_abs());
    let a = reach(to, "POST", &headers, Some(&body), timeout, r.stop, "crew").map_err(|e| match e {
        _ if r.stop.stopped() => Trouble::stopped(),
        Miss::Late => away(format!("{name} did not answer within {seconds} s.")),
        _ => away(format!("Could not reach {name} at {}. Is it running?", origin(to))),
    })?;
    let (status, ok) = (a.status, a.ok());
    if (300..400).contains(&status) { return Err(wrong(format!("{name} at {} answered with a redirect (HTTP {status}) and was not followed. Check its address.", origin(to)))); }
    let bytes = a.read(MAX_RESPONSE).map_err(|e| match e {
        Miss::Large => wrong(format!("{name}'s reply was larger than {} KB.", MAX_RESPONSE / 1024)),
        _ if r.stop.stopped() => Trouble::stopped(),
        Miss::Late => away(format!("{name} began to answer and did not finish within {seconds} s.")),
        _ => away(format!("{name} closed the connection before its reply was complete.")),
    })?;
    let text = String::from_utf8_lossy(&bytes);
    let json = js::parse(&text).unwrap_or(Value::Null);
    if !ok {
        let why = if js_true(&json["error"]["message"]) { string(&json["error"]["message"]) } else if js_true(&json["error"]) { string(&json["error"]) } else { js::head(&text, 200).to_owned() };
        return Err(Trouble { text: format!("{name} answered {status}: {}", js::head(&why, 300)), unreachable: matches!(status, 502..=504), aborted: false });
    }
    if !(json.is_object() || json.is_array()) { return Err(wrong(format!("{name} did not answer with JSON."))); }
    Ok(json)
}
/// A model's arguments, as an object or as the text of one. Nothing when they are neither: the runner
/// tells the model.
fn arguments(raw: &Value) -> Option<Value> {
    match raw { Value::Object(_) => Some(raw.clone()), Value::String(s) if s.is_empty() => Some(json!({})), Value::String(s) => js::parse(s).filter(Value::is_object), _ => None }
}
/// What both kinds of endpoint answer alike: the words, the calls and the count of tokens.
fn reply(r: &Request<'_>, whole: &Value, msg: &Value, sent: &Value, id: impl Fn(&Value, String) -> String, counts: (&Value, &Value), cut: bool) -> Reply {
    let calls = msg["tool_calls"].as_array().into_iter().flatten().enumerate().map(|(i, t)| Asked { id: id(t, format!("call_{i}")), name: or_empty(&t["function"]["name"]), arguments: arguments(&t["function"]["arguments"]) }).collect();
    let usage = match (js::safe_int(counts.0), js::safe_int(counts.1)) {
        (Some(input), Some(output)) => Tokens { input, output, estimated: false },
        _ => Tokens { input: estimate(&js::stringify(sent)), output: estimate(&js::stringify(msg)), estimated: true },
    };
    let model = if js_true(&whole["model"]) { string(&whole["model"]) } else { r.config["model"].as_str().unwrap_or("").into() };
    Reply { text: msg["content"].as_str().unwrap_or("").into(), calls, model, usage, truncated: cut, protocol_error: None }
}
fn told(m: &Value) -> Vec<&Value> { m["toolCalls"].as_array().into_iter().flatten().collect() }
fn given(t: &Value) -> Value { if js_true(&t["arguments"]) { t["arguments"].clone() } else { json!({}) } }
/// The tool messages as each endpoint writes them; the others keep their role and content.
fn messages(r: &Request<'_>, said: impl Fn(&Value) -> Value, result: impl Fn(&Value) -> Value) -> Value {
    r.messages.iter().map(|m| match m["role"].as_str() { Some("assistant") => said(m), Some("tool") => result(m), _ => json!({ "role": m["role"], "content": m["content"] }) }).collect()
}

fn ollama(r: &Request<'_>) -> Result<Reply, Trouble> {
    let list = messages(r, |m| {
        let mut v = json!({ "role": "assistant", "content": if js_true(&m["content"]) { m["content"].clone() } else { "".into() } });
        let calls = told(m);
        if !calls.is_empty() { v["tool_calls"] = calls.iter().map(|t| json!({ "function": { "name": t["name"], "arguments": given(t) } })).collect(); }
        v
    }, |m| json!({ "role": "tool", "tool_name": m["toolName"], "content": m["content"] }));
    let tools = Value::from(r.tools);
    let asked = estimate(&js::stringify(&list)) + if r.tools.is_empty() { 0 } else { estimate(&js::stringify(&tools)) };
    let mut options = json!({ "num_ctx": context_size(asked as f64 * MARGIN + r.max_output_tokens.unwrap_or(REPLY_ROOM) as f64) });
    if let Some(n) = r.max_output_tokens { options["num_predict"] = n.into(); }
    let to = format!("{}/api/chat", r.config["endpoint"].as_str().unwrap_or(""));
    let j = post(r, &to, &json!({ "model": r.config["model"], "stream": false, "tools": tools, "messages": list, "options": options }), None, "Ollama")?;
    let msg = &j["message"];
    if !(msg.is_object() || msg.is_array()) { return Err(wrong("Ollama answered without a message.".into())); }
    Ok(reply(r, &j, msg, &list, |_, or| or, (&j["prompt_eval_count"], &j["eval_count"]), j["done_reason"] == "length"))
}
fn openai(r: &Request<'_>) -> Result<Reply, Trouble> {
    let endpoint = r.config["endpoint"].as_str().unwrap_or("");
    let key = match r.config["keyEnv"].as_str() {
        None => None,
        Some(name) => Some(r.keys.get(name).ok_or_else(|| wrong(format!("Set the environment variable {name} to this endpoint's key, then start LIMINAL OS again.")))?),
    };
    let place = http::place(endpoint).ok_or_else(|| wrong("Invalid URL".into()))?;
    let list = messages(r, |m| {
        let mut v = json!({ "role": "assistant", "content": if js_true(&m["content"]) { m["content"].clone() } else { Value::Null } });
        let calls = told(m);
        if !calls.is_empty() { v["tool_calls"] = calls.iter().map(|t| json!({ "id": t["id"], "type": "function", "function": { "name": t["name"], "arguments": js::stringify(&given(t)) } })).collect(); }
        v
    }, |m| json!({ "role": "tool", "tool_call_id": m["toolCallId"], "content": m["content"] }));
    let mut body = json!({ "model": r.config["model"], "stream": false, "tools": r.tools });
    // OpenAI's own API names the reply cap differently from the servers that copy it.
    if let Some(n) = r.max_output_tokens { body[if place.name == "api.openai.com" { "max_completion_tokens" } else { "max_tokens" }] = n.into(); }
    body["messages"] = list.clone();
    let j = post(r, &format!("{endpoint}/chat/completions"), &body, key.as_deref(), place.host)?;
    let (first, u) = (&j["choices"][0], &j["usage"]);
    let msg = &first["message"];
    if !(msg.is_object() || msg.is_array()) { return Err(wrong("The endpoint answered without a message.".into())); }
    let id = |t: &Value, or| if js_true(&t["id"]) { js::head(&string(&t["id"]), 80).to_owned() } else { or };
    Ok(reply(r, &j, msg, &list, id, (&u["prompt_tokens"], &u["completion_tokens"]), first["finish_reason"] == "length"))
}

const CHECK_TIMEOUT_MS: i64 = 4000;
const MAX_BODY: usize = 512 * 1024;
/// A bounded GET that reads JSON. An error never repeats a header, so a key cannot leak through it.
fn list(to: &str, key: Option<&str>, timeout_ms: i64, name: &str) -> Res<Value> {
    let headers: Vec<_> = key.map(|k| ("authorization", bearer(k))).into_iter().collect();
    let stop = Stop::default();
    let a = match reach(to, "GET", &headers, None, Duration::from_millis(timeout_ms.max(0).unsigned_abs()), &stop, "health") {
        Ok(a) => a,
        Err(Miss::Late) => fail!("{name} did not answer within {} s.", js::round(timeout_ms as f64 / 1000.0)),
        Err(_) => fail!("Could not reach {name} at {}. Is it running?", origin(to)),
    };
    match a.status {
        s @ 300..=399 => fail!("{name} at {} answered with a redirect (HTTP {s}) and was not followed. Check its address.", origin(to)),
        s @ (401 | 403) => fail!("{name} refused the key (HTTP {s})."),
        s if !a.ok() => fail!("{name} answered HTTP {s}."),
        _ => {}
    }
    match a.read(MAX_BODY) {
        Ok(b) => js::parse(&String::from_utf8_lossy(&b)).ok_or_else(|| Fail(format!("{name} did not answer with JSON."))),
        Err(Miss::Large) => fail!("{name}'s list of models was larger than {} KB.", MAX_BODY / 1024),
        // The words the original has here are the ones `fetch` gives.
        Err(Miss::Late) => fail!("The operation was aborted due to timeout"),
        Err(_) => fail!("terminated"),
    }
}
/// The models that Ollama on this computer has, for the owner to choose one from. Those that run on a
/// machine elsewhere are left out, as in the original.
pub fn installed(endpoint: Option<&str>) -> Res<Vec<String>> {
    let c = validate(&json!({ "kind": "ollama", "model": "any", "endpoint": endpoint }))?;
    let j = list(&format!("{}/api/tags", c["endpoint"].as_str().unwrap_or("")), None, CHECK_TIMEOUT_MS, "Ollama")?;
    let here = |m: &&Value| !js_true(&m["remote_host"]) && !js_true(&m["remote_model"]) && validate(&json!({ "kind": "ollama", "model": m["name"] })).is_ok();
    Ok(j["models"].as_array().into_iter().flatten().filter(here).filter_map(|m| m["name"].as_str().map(str::to_owned)).take(200).collect())
}
/// Asks one provider whether it can be reached and has the model, with no prompt and no task text.
/// The answer is yes, no, or nothing when there is no way to ask without running the model.
pub fn health(config: &Value, keys: &Keys, timeout_ms: Option<i64>) -> Res<(Option<bool>, i64, String)> {
    let c = validate(config)?;
    let started = std::time::Instant::now();
    let (ok, said) = asked(&c, keys, timeout_ms.unwrap_or(CHECK_TIMEOUT_MS)).unwrap_or_else(|e| (Some(false), js::head(&e.0, 300).to_owned()));
    Ok((ok, started.elapsed().as_millis() as i64, said))
}
fn asked(c: &Value, keys: &Keys, timeout_ms: i64) -> Res<(Option<bool>, String)> {
    let (model, endpoint) = (c["model"].as_str().unwrap_or(""), c["endpoint"].as_str().unwrap_or(""));
    Ok(match kind(c) {
        "scripted" => (None, "A script, not a model. There is nothing to reach.".into()),
        "ollama" => {
            let j = list(&format!("{endpoint}/api/tags"), None, timeout_ms, "Ollama")?;
            if j["models"].as_array().into_iter().flatten().any(|m| m["name"] == model || m["model"] == model) { (Some(true), format!("Ollama is running and has {model}.")) } else { (Some(false), format!("Ollama is running, but {model} is not pulled.")) }
        }
        "openai-compatible" => {
            let key = match c["keyEnv"].as_str() {
                None => None,
                Some(name) => match keys.get(name) { Some(k) => Some(k), None => return Ok((Some(false), format!("The environment variable {name} is not set, so nothing was sent."))) },
            };
            let name = http::place(endpoint).map_or(endpoint, |p| p.host);
            let j = list(&format!("{endpoint}/models"), key.as_deref(), timeout_ms, name)?;
            let ids: Vec<&str> = j["data"].as_array().into_iter().flatten().filter_map(|m| m["id"].as_str()).collect();
            let more = if ids.len() > 10 { format!(" and {} more", ids.len() - 10) } else { String::new() };
            let listed = if ids.is_empty() { " It lists no model.".into() } else { format!(" Its models: {}{more}.", ids.iter().take(10).map(|x| js::head(x, 80)).collect::<Vec<_>>().join(", ")) };
            if ids.contains(&model) { (Some(true), format!("{name} answered and lists {model}.{listed}")) } else { (None, format!("{name} answered, but does not list {model}. It is tried when a task uses it.{listed}")) }
        }
        _ => (None, "Not asked here. It is tried when a task uses it.".into()),
    })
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
