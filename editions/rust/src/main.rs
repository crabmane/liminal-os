#![forbid(unsafe_code)]
mod cli;

struct Probe(u32);
impl eframe::App for Probe {
    fn ui(&mut self, ui: &mut eframe::egui::Ui, frame: &mut eframe::Frame) {
        ui.heading("probe");
        self.0 += 1;
        if self.0 == 3 { println!("{:?}", frame.wgpu_render_state().map(|s| s.adapter.get_info())); }
        if self.0 > 5 { ui.ctx().send_viewport_cmd(eframe::egui::ViewportCommand::Close); }
        ui.ctx().request_repaint();
    }
}
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if !args.is_empty() {
        if let Err(e) = cli::run(&args) { eprintln!("{e}"); std::process::exit(2); }
        return;
    }
    eframe::run_native("LIMINAL OS", eframe::NativeOptions::default(), Box::new(|_| Ok(Box::new(Probe(0))))).unwrap();
}
