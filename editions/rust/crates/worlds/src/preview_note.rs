//! archive.gd (3D): the rules of its one note, `user://archive-preview-v1.txt`: plain text of at most
//! 8 KiB that is saved only when asked. A note that cannot be read is left as it is and saving is off.
//! The room, its panels and the writing itself are left out: `save` returns the text that would be saved.
use liminal_base::{fail, Res};

pub const FILE: &str = "archive-preview-v1.txt";
pub const LIMIT: usize = 8192;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Note { saved: String, pub text: String, unreadable: bool }
impl Note {
    /// The note as its file has it, nothing when there is none. What is no UTF-8 is shown as the engine
    /// shows it, with a mark in its place.
    pub fn open(file: Option<&[u8]>) -> Self {
        match file {
            Some(b) if b.len() > LIMIT => Self { unreadable: true, ..Self::default() },
            b => { let saved = crate::gd::shown(b.unwrap_or_default()); Self { text: saved.clone(), saved, unreadable: false } }
        }
    }
    pub fn editable(&self) -> bool { !self.unreadable }
    pub fn draft(&self) -> bool { !self.unreadable && self.text != self.saved }
    /// The text to save. From then on it is what is saved.
    pub fn save(&mut self) -> Res<&str> {
        if self.unreadable { fail!("{}", self.status()); }
        if self.text.len() > LIMIT { fail!("Note exceeds 8 KiB. Nothing saved."); }
        self.saved.clone_from(&self.text);
        Ok(&self.saved)
    }
    pub fn status(&self) -> &'static str {
        if self.unreadable { "Cannot read the note. Saving disabled." } else if self.draft() { "Unsaved draft. Kept until you quit." } else { "No unsaved changes." }
    }
}
