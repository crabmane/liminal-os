//! A colour theme that a plugin adds, over the desk and the tools. The maps, your room and the city keep
//! the colours they were drawn in, as do the windows that open over them. Counterpart of `applyTheme` in
//! `src/ui/market-panel.mjs`.
use crate::app::{ink, PAPER, QUIET};
use eframe::egui::{self, Color32, Visuals};
use liminal_base::Value;
use std::cell::RefCell;

/// The page's own colours, each with the name a theme gives it.
const OWN: [(u32, &str); 8] = [(0x17142a, "bg"), (0x1f1b38, "panel"), (0x0f0d1f, "panel2"), (PAPER, "fg"), (QUIET, "muted"), (0x6f678f, "edge"), (0xffc999, "accent"), (0xbaf4d1, "green")];
/// What is chosen, and what the main button shows.
const STRONG: u32 = 0x6b5aa8;
#[derive(Clone)]
struct Shades { own: [Color32; 8], strong: Color32, soft: Color32, field: Color32 }
thread_local! { static NOW: RefCell<Option<Shades>> = const { RefCell::new(None) }; }

fn hex(c: Color32) -> String { format!("#{:02x}{:02x}{:02x}", c.r(), c.g(), c.b()) }
fn contrast(a: Color32, b: Color32) -> f64 { liminal_harness::plugins::contrast(&hex(a), &hex(b)) }
impl Shades {
    fn of(theme: &Value) -> Self {
        let named = |k: &str| theme["colors"][k].as_str().filter(|c| c.len() == 7).and_then(|c| Color32::from_hex(c).ok());
        let own = OWN.map(|(c, k)| named(k).unwrap_or(ink(c)));
        let [_, panel, panel2, fg, _, edge, accent, _] = own;
        // Words stay readable on what a theme is not asked about: a button, a choice, a field.
        let mixed = |with: Color32, most: f32| (0..=6).map(|i| panel.lerp_to_gamma(with, most * (6 - i) as f32 / 6.0)).find(|c| contrast(fg, *c) >= 4.5).unwrap_or(panel);
        Self { own, strong: mixed(accent, 0.6), soft: mixed(edge, 0.6), field: if contrast(fg, panel2) >= 4.5 { panel2 } else { panel } }
    }
}
/// Takes up the theme the owner chose, or the app's own colours.
pub fn set(theme: Option<&Value>) { NOW.with(|n| *n.borrow_mut() = theme.map(Shades::of)); }
/// A colour of the page as the theme has it. One that a theme does not name stays, unless it could not be
/// read on the page: then it is that of the words.
pub fn shade(c: u32) -> Color32 {
    NOW.with(|n| {
        let n = n.borrow();
        let Some(t) = n.as_ref() else { return ink(c) };
        if c == STRONG { return t.strong; }
        if let Some(i) = OWN.iter().position(|o| o.0 == c) { return t.own[i]; }
        if contrast(ink(c), t.own[0]).min(contrast(ink(c), t.own[1])) >= 3.0 { ink(c) } else { t.own[3] }
    })
}
/// The app's own look.
pub fn plain() -> Visuals {
    let mut v = Visuals::dark();
    v.panel_fill = ink(0x17142a); v.window_fill = ink(0x1f1b38); v.override_text_color = Some(ink(PAPER)); v.extreme_bg_color = ink(0x0f0d1f);
    v.selection.bg_fill = ink(STRONG); v.hyperlink_color = ink(0xffc999);
    v
}
/// Dresses the part of the window that is drawn in `ui`.
pub fn dress(ui: &mut egui::Ui) {
    NOW.with(|n| if let Some(t) = n.borrow().as_ref() {
        let [bg, panel, _, fg, _, edge, accent, _] = t.own;
        let v = ui.visuals_mut();
        v.dark_mode = contrast(bg, Color32::BLACK) < contrast(bg, Color32::WHITE);
        (v.panel_fill, v.window_fill, v.override_text_color, v.extreme_bg_color, v.text_edit_bg_color, v.hyperlink_color, v.faint_bg_color) = (bg, panel, Some(fg), t.field, Some(t.field), accent, panel);
        v.selection.bg_fill = t.strong;
        for (w, fill) in [(&mut v.widgets.noninteractive, panel), (&mut v.widgets.inactive, t.soft), (&mut v.widgets.hovered, t.strong), (&mut v.widgets.active, t.strong), (&mut v.widgets.open, t.soft)] { (w.bg_fill, w.weak_bg_fill, w.fg_stroke.color, w.bg_stroke.color) = (fill, fill, fg, edge); }
    });
}
/// The ground of the bar and of the desk.
pub fn ground(style: &egui::Style) -> egui::Frame { egui::Frame::side_top_panel(style).fill(shade(0x17142a)) }

#[cfg(test)]
mod tests {
    use super::*;
    use liminal_base::json;
    #[test]
    fn a_theme_colours_the_page_and_every_word_stays_readable() {
        assert_eq!(shade(0xffc999), ink(0xffc999));
        // Light, and with a panel and an edge its words could not be read on.
        let light = json!({ "colors": { "bg": "#ffffff", "panel": "#f4f4f4", "panel2": "#333333", "fg": "#202020", "muted": "#505050", "edge": "#101010", "accent": "#803000", "green": "#005020" } });
        set(Some(&light));
        assert_eq!((hex(shade(0x17142a)), hex(shade(PAPER)), hex(shade(0xffc999))), ("#ffffff".into(), "#202020".into(), "#803000".into()));
        assert_eq!(hex(shade(0xffd69f)), "#202020", "a warning that could not be seen on white takes the colour of the words");
        assert_eq!(hex(shade(0x9c1010)), "#9c1010");
        NOW.with(|n| { let n = n.borrow(); let t = n.as_ref().unwrap(); for c in [t.strong, t.soft, t.field] { assert!(contrast(t.own[3], c) >= 4.5, "{}", hex(c)); } });
        // A colour that is no colour is the page's own.
        set(Some(&json!({ "colors": { "fg": "red", "bg": "#17142a" } })));
        assert_eq!(shade(PAPER), ink(PAPER));
        set(None);
        assert_eq!(shade(STRONG), ink(STRONG));
    }
}
