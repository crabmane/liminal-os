//! Notices by topic with a receipt for every subscriber (src/core/post-office.js). A notice is queued
//! until whoever carries it says that it arrived or failed; nothing here sends anything.
use crate::quest_board::need;
use liminal_base::{fail, js, json, Fail, Res, Value};

#[derive(Clone, Debug)]
struct Message { id: String, topic: String, body: String, at: Option<i64>, receipts: Vec<(String, &'static str)> }
impl Message {
    fn json(&self) -> Value { json!({"id": self.id, "topic": self.topic, "body": self.body, "at": self.at, "receipts": self.receipts.iter().map(|(who, status)| json!({"who": who, "status": status})).collect::<Vec<_>>()}) }
}
#[derive(Clone, Debug, Default)]
struct Topic { name: String, subscribers: Vec<String>, messages: Vec<Message> }
#[derive(Clone, Debug, Default)]
pub struct PostOffice { topics: Vec<Topic>, sent: usize }
impl PostOffice {
    /// A topic comes to be when it is first named.
    fn topic(&mut self, name: &str) -> Res<&mut Topic> {
        need(name, "topic")?;
        let at = self.topics.iter().position(|t| t.name == name).unwrap_or(self.topics.len());
        if at == self.topics.len() { self.topics.push(Topic { name: name.into(), ..Topic::default() }); }
        Ok(&mut self.topics[at])
    }
    pub fn subscribe(&mut self, name: &str, who: &str) -> Res<Vec<String>> {
        let t = self.topic(name)?;
        need(who, "subscribe: who")?;
        if !t.subscribers.iter().any(|s| s == who) { t.subscribers.push(who.into()); }
        Ok(t.subscribers.clone())
    }
    pub fn unsubscribe(&mut self, name: &str, who: &str) -> Res<Vec<String>> { let t = self.topic(name)?; t.subscribers.retain(|s| s != who); Ok(t.subscribers.clone()) }
    pub fn subscribers(&mut self, name: &str) -> Res<Vec<String>> { Ok(self.topic(name)?.subscribers.clone()) }
    pub fn publish(&mut self, name: &str, body: &str, at: Option<i64>) -> Res<Value> {
        let sent = self.sent + 1;
        let t = self.topic(name)?;
        let m = Message { id: format!("msg-{sent}"), topic: name.into(), body: js::head(need(body, "publish: body")?, 2000).into(), at, receipts: t.subscribers.iter().map(|w| (w.clone(), "queued")).collect() };
        let told = m.json();
        t.messages.push(m);
        self.sent = sent;
        Ok(told)
    }
    /// `arrived` is true for delivered and false for failed.
    pub fn confirm(&mut self, name: &str, id: &str, who: &str, arrived: Option<bool>) -> Res<Value> {
        let m = self.topic(name)?.messages.iter_mut().find(|m| m.id == id).ok_or_else(|| Fail(format!("no such message {id} on {name}")))?;
        let r = m.receipts.iter_mut().find(|r| r.0 == who).ok_or_else(|| Fail(format!("{who} was not a subscriber when {id} was published")))?;
        let Some(arrived) = arrived else { fail!("confirm: ok must be true (delivered) or false (failed)") };
        r.1 = if arrived { "delivered" } else { "failed" };
        Ok(m.json())
    }
    pub fn inbox(&mut self, name: &str) -> Res<Vec<Value>> { Ok(self.topic(name)?.messages.iter().map(Message::json).collect()) }
    pub fn summary(&mut self, name: &str) -> Res<Value> {
        let t = self.topic(name)?;
        let count = |status: &str| t.messages.iter().flat_map(|m| &m.receipts).filter(|r| r.1 == status).count();
        Ok(json!({"topic": name, "messages": t.messages.len(), "subscribers": t.subscribers.len(), "queued": count("queued"), "delivered": count("delivered"), "failed": count("failed")}))
    }
}
