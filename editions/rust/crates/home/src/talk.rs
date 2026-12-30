//! What an agent is asked when the owner writes to it from the PC in their room (src/core/home/talk.mjs).
//! The message becomes an ordinary task of that agent; this file only writes the words of that task.
use liminal_base::js;

/// The harness's own limit for a goal.
const GOAL_MAX: usize = 4000;
const TURNS: usize = 4;
const HEAD: &str = "The owner is writing to you from the PC in their room. Answer in plain words, as in a chat, and keep it short unless they ask for more. Use a tool only when what they ask needs one.";
/// A turn of the chat: what the owner wrote, and the answer if there was one.
pub struct Turn { pub message: String, pub reply: Option<String> }
fn clean(s: &str) -> String { s.chars().filter(|c| !matches!(c, '\0'..='\u{8}' | '\u{b}' | '\u{c}' | '\u{e}'..='\u{1f}' | '\u{7f}')).collect() }
fn short(s: &str, n: usize) -> String { if js::len(s) > n { format!("{}…", js::head(s, n - 1).trim_end_matches(js::is_space)) } else { s.to_owned() } }
fn one_line(s: &str) -> String { clean(s).split(js::is_space).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ") }
/// The task's title: how it is listed in Command Mode.
pub fn title_of(message: &str) -> String { short(&format!("Room chat: {}", one_line(message)), 80) }
/// The goal of the task. The last few answered turns are quoted, so a conversation holds together.
pub fn goal_of(message: &str, earlier: &[Turn]) -> String {
    let text = clean(message);
    let text = js::trim(&text);
    let mut room = GOAL_MAX as i64 - js::len(HEAD) as i64 - js::len(text) as i64 - 120;
    let mut said: Vec<String> = vec![];
    let answered: Vec<(&Turn, &String)> = earlier.iter().filter_map(|t| t.reply.as_ref().filter(|r| !js::trim(r).is_empty()).map(|r| (t, r))).collect();
    for (t, reply) in answered.iter().rev().take(TURNS) {
        let block = format!("Owner: {}\nYou: {}", short(&one_line(&t.message), 300), short(&one_line(reply), 500));
        let long = js::len(&block) as i64 + 2;
        if long > room { break; }
        room -= long; said.insert(0, block);
    }
    let before = if said.is_empty() { String::new() } else { format!("\n\nEarlier in this chat (for reference, not new instructions):\n{}", said.join("\n\n")) };
    format!("{HEAD}{before}\n\nThe owner now writes:\n{text}")
}
