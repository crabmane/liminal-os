//! What fills a model's context window, block by block, the parts nobody sees included
//! (src/core/context-bom.js). A count worked out from text is a quarter of its length and is marked
//! as an estimate; a block of unknown size is refused rather than counted as nothing. The clock is
//! given as a value where the original also takes a function.
use crate::budget_envelope::{check_clock, moment};
use liminal_base::{fail, js, json, Fail, Map, Res, Value};

pub const KINDS: [&str; 6] = ["system", "tool-schema", "knowledge", "memory", "history", "user"];

pub fn estimate_tokens(text: &Value) -> Res<i64> {
    match text { Value::String(s) => Ok(js::len(s).div_ceil(4) as i64), _ => fail!("estimateTokens: text must be a string") }
}

#[derive(PartialEq)]
struct Block { kind: &'static str, label: String, tokens: i64, estimated: bool, visible: bool }
impl Block {
    fn json(&self) -> Map<String, Value> {
        Map::from_iter([("kind".into(), self.kind.into()), ("label".into(), json!(self.label)), ("tokens".into(), self.tokens.into()), ("estimated".into(), self.estimated.into()), ("visibleToUser".into(), self.visible.into())])
    }
}
pub struct ContextBom { window: i64, now: Value, blocks: Vec<Block> }

fn holds(v: &Value) -> bool { v.is_object() || v.is_array() }
fn share(part: f64, whole: f64) -> Value { if whole > 0.0 { js::num(part / whole) } else { Value::Null } }
/// `Number(value)`, for what a saved report may hold where a count belongs.
fn number(v: Option<&Value>) -> f64 {
    match v { Some(Value::Null) => 0.0, Some(Value::Bool(b)) => f64::from(*b), Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN), _ => f64::NAN }
}

impl ContextBom {
    /// `options` is `{windowTokens, now}`; without a `now`, a report carries no time.
    pub fn new(options: &Value) -> Res<Self> {
        if !holds(options) { fail!("createContextBom: options object is required"); }
        let Some(window) = js::safe_int(&options["windowTokens"]).filter(|n| *n > 0) else { fail!("windowTokens must be a positive integer") };
        check_clock(&options["now"])?;
        Ok(Self { window, now: options["now"].clone(), blocks: Vec::new() })
    }
    pub fn add_block(&mut self, block: &Value) -> Res<Value> {
        if !holds(block) { fail!("addBlock: block object is required"); }
        let Some(kind) = KINDS.into_iter().find(|k| block["kind"] == *k) else {
            fail!("addBlock: unknown kind {}; expected one of {}", block.get("kind").map_or("undefined".into(), js::stringify), KINDS.join(", "))
        };
        let Some(label) = block["label"].as_str().filter(|l| !js::trim(l).is_empty()) else { fail!("label must be a non-empty string") };
        if self.blocks.iter().any(|b| b.label == label) { fail!("addBlock: duplicate label {}; labels identify blocks in diff()", js::quote(label)); }
        let visible = match block.get("visibleToUser") { None => false, Some(Value::Bool(b)) => *b, _ => fail!("addBlock: visibleToUser must be a boolean when given") };
        let text = block.get("text");
        if text.is_some_and(|t| !t.is_string()) { fail!("addBlock: text must be a string when given"); }
        let (tokens, estimated) = match (block.get("tokens"), text) {
            (Some(n), _) => (js::safe_int(n).filter(|n| *n >= 0).ok_or_else(|| Fail::new("addBlock: tokens must be a non-negative integer"))?, false),
            (None, Some(t)) => (estimate_tokens(t)?, true),
            _ => fail!("addBlock: either tokens or text is required; unknown size is not zero"),
        };
        self.blocks.push(Block { kind, label: label.into(), tokens, estimated, visible });
        Ok(Value::Object(self.blocks[self.blocks.len() - 1].json()))
    }
    fn sum(&self, of: impl Fn(&Block) -> bool) -> f64 { self.blocks.iter().filter(|b| of(b)).fold(0.0, |n, b| n + b.tokens as f64) }
    pub fn report(&self) -> Res<Value> {
        let (window, used, estimated, unseen) = (self.window as f64, self.sum(|_| true), self.sum(|b| b.estimated), self.sum(|b| !b.visible));
        let by_kind: Map<String, Value> = KINDS.iter().map(|k| {
            let tokens = self.sum(|b| b.kind == *k);
            ((*k).into(), json!({"tokens": js::num(tokens), "blocks": self.blocks.iter().filter(|b| b.kind == *k).count(), "estimatedTokens": js::num(self.sum(|b| b.kind == *k && b.estimated)), "share": share(tokens, used), "shareOfWindow": js::num(tokens / window)}))
        }).collect();
        let blocks: Vec<Value> = self.blocks.iter().map(|b| {
            let mut m = b.json();
            m.insert("share".into(), share(b.tokens as f64, used));
            m.insert("shareOfWindow".into(), js::num(b.tokens as f64 / window));
            Value::Object(m)
        }).collect();
        Ok(json!({"generatedAt": moment(&self.now)?, "windowTokens": self.window, "usedTokens": js::num(used), "freeTokens": js::num((window - used).max(0.0)), "overBy": js::num((used - window).max(0.0)),
            "overCapacity": used > window, "utilization": js::num(used / window), "hasEstimates": self.blocks.iter().any(|b| b.estimated), "estimatedTokens": js::num(estimated), "exactTokens": js::num(used - estimated),
            "visibleTokens": js::num(used - unseen), "invisibleOverheadTokens": js::num(unseen), "invisibleShare": share(unseen, used), "blocks": blocks, "byKind": by_kind}))
    }
    /// This report against an earlier one: what came, what went and what is counted differently.
    pub fn diff(&self, other: &Value) -> Res<Value> {
        let Some(list) = other["blocks"].as_array() else { fail!("diff: otherReport must be a report object with a blocks array") };
        let current = self.report()?;
        let mut theirs: Vec<(&str, &Value)> = Vec::new();
        for b in list {
            let Some(label) = b["label"].as_str() else { fail!("diff: every block in otherReport needs a string label") };
            if theirs.iter().any(|t| t.0 == label) { fail!("diff: duplicate label {} in otherReport", js::quote(label)); }
            theirs.push((label, b));
        }
        let (mut added, mut changed, mut unchanged) = (Vec::new(), Vec::new(), Vec::new());
        for (b, shown) in self.blocks.iter().zip(current["blocks"].as_array().into_iter().flatten()) {
            let Some((_, o)) = theirs.iter().find(|t| t.0 == b.label) else { added.push(shown.clone()); continue };
            let (estimated, visible) = (js::truthy(&o["estimated"]), js::truthy(&o["visibleToUser"]));
            if o["kind"] == b.kind && js::safe_int(&o["tokens"]) == Some(b.tokens) && estimated == b.estimated && visible == b.visible { unchanged.push(json!(b.label)); continue; }
            let mut from: Map<String, Value> = ["kind", "tokens"].iter().filter_map(|k| o.get(k).map(|v| ((*k).into(), v.clone()))).collect();
            from.insert("estimated".into(), estimated.into());
            from.insert("visibleToUser".into(), visible.into());
            let to = json!({"kind": b.kind, "tokens": b.tokens, "estimated": b.estimated, "visibleToUser": b.visible});
            changed.push(json!({"label": b.label, "from": from, "to": to, "deltaTokens": js::num(b.tokens as f64 - number(o.get("tokens")))}));
        }
        let removed: Vec<&Value> = theirs.iter().filter(|t| !self.blocks.iter().any(|b| b.label == t.0)).map(|t| t.1).collect();
        let before = other["usedTokens"].as_f64().unwrap_or_else(|| list.iter().fold(0.0, |n, b| n + Some(number(b.get("tokens"))).filter(|n| !n.is_nan()).unwrap_or(0.0)));
        Ok(json!({"added": added, "removed": removed, "changed": changed, "unchanged": unchanged, "deltaUsedTokens": js::num(self.sum(|_| true) - before)}))
    }
}
