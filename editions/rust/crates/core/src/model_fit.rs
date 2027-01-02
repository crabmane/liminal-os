//! Which local models this computer can hold (src/core/model-fit.js). The machine's numbers are
//! measured and a model's own numbers come from Ollama; the memory a model will need is an estimate,
//! made the way Ollama makes its own before loading one: the size of the weights plus two 16-bit values
//! (key and value) for every layer, attention head and token of context.
use liminal_base::{js, json, Value};

/// Ollama's own default below 24 GiB of graphics memory.
pub const BASE_CONTEXT: f64 = 4096.0;
const MB: f64 = 1_048_576.0;
fn count(v: &Value) -> Option<f64> { js::safe_int(v).filter(|n| *n > 0).map(|n| n as f64) }

/// `{bytesPerToken, maxContext}` from the fields Ollama names after the model's architecture, for
/// example "llama.block_count". Null when they do not say enough.
pub fn layout_of(info: &Value) -> Value {
    let read = || {
        let arch = info["general.architecture"].as_str().filter(|a| (1..=40).contains(&a.len()) && a.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'.' | b'-')))?;
        let get = |key: &str| count(&info[format!("{arch}.{key}").as_str()]);
        let (layers, heads, width) = (get("block_count")?, get("attention.head_count")?, get("embedding_length")?);
        // A model without the separate count gives every head its own key and value.
        let kv = if info.get(format!("{arch}.attention.head_count_kv").as_str()).is_some() { get("attention.head_count_kv")? } else { heads };
        Some(json!({"bytesPerToken": js::num(4.0 * layers * kv * (width / heads).floor()), "maxContext": get("context_length").map(js::num)}))
    };
    read().unwrap_or(Value::Null)
}
/// `machine` is `{totalMB, freeMB}` of ordinary memory; `cards` are the graphics cards, of which only
/// those whose memory was measured count.
pub fn fit_model(model: &Value, machine: &Value, cards: &[Value]) -> Value {
    let mut out = json!({});
    if let Some(v) = model.get("name") { out["name"] = v.clone(); }
    let size = count(&model["size"]);
    out["sizeMB"] = size.map(|s| js::num(js::round(s / MB))).into();
    for k in ["parameters", "quantization", "canChat"] { if let Some(v) = model.get(k) { out[k] = v.clone(); } }
    let mut say = |need: Value, verdict: &str, now: Value, context: Value| { for (k, v) in [("needMB", need), ("verdict", verdict.into()), ("contextNow", now), ("context", context)] { out[k] = v; } };
    let Some(size) = size else { say(Value::Null, "unknown", Value::Null, Value::Null); return out; };
    let known = || cards.iter().filter_map(|c| Some((c["totalMB"].as_f64()?, c["usedMB"].as_f64()?)));
    let card_free: f64 = known().map(|(total, used)| (total - used).max(0.0)).sum();
    let card_total: f64 = known().map(|c| c.0).sum();
    let (free, total) = (machine["freeMB"].as_f64().unwrap_or(f64::NAN), machine["totalMB"].as_f64().unwrap_or(f64::NAN));
    let layout = Some(&model["layout"]).filter(|l| js::truthy(l)).map(|l| (l["bytesPerToken"].as_f64().unwrap_or(f64::NAN), l["maxContext"].as_f64()));
    let context = BASE_CONTEXT.min(layout.and_then(|l| l.1).unwrap_or(BASE_CONTEXT));
    let need = ((size + layout.map_or(0.0, |l| l.0 * context)) / MB).ceil();
    let verdict = if need <= card_free { "graphics" }
        else if free.is_finite() && need <= free + card_free { "now" }
        else if !free.is_finite() || !total.is_finite() { "unknown" }
        else if need <= total + card_total { "close" } else { "no" };
    let now = layout.filter(|_| matches!(verdict, "graphics" | "now")).map(|(per, max)| {
        let usable = if free.is_finite() { free + card_free } else { card_free };
        let room = ((usable * MB - size) / per).floor();
        context.max((room / 1024.0).floor() * 1024.0).min(max.unwrap_or(f64::INFINITY))
    });
    say(js::num(need), verdict, now.map(js::num).into(), layout.map(|_| js::num(context)).into());
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unavailable_ram_is_not_a_false_negative() {
        let model = json!({"size": 1_073_741_824_i64, "layout": null});
        let unknown = json!({"totalMB": null, "freeMB": null});
        let v = fit_model(&model, &unknown, &[]);
        assert_eq!(v["verdict"], "unknown");
        assert_eq!(v["needMB"], 1024);
        assert!(v["contextNow"].is_null());
        assert_eq!(fit_model(&model, &unknown, &[json!({"totalMB": 4096, "usedMB": 0})])["verdict"], "graphics");
        assert_eq!(fit_model(&model, &json!({"totalMB": 512, "freeMB": 256}), &[])["verdict"], "no");
        assert_eq!(fit_model(&model, &json!({"totalMB": 4096, "freeMB": 2048}), &[])["verdict"], "now");
    }
}
