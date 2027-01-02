//! Runs one call of a plugin's WebAssembly tool. Rust counterpart of `src/harness/plugin-host.js`.
//!
//! The original starts a process of its own for each call, with every permission of Node taken away.
//! Here the code is interpreted (the crate `wasmi`) on a thread of this program: it is never turned into
//! machine code, it is given no imports, and all it can reach is its own memory of at most 16 MB. There
//! is no second process around the interpreter, so a mistake in the interpreter itself would not be
//! caught by one.
//!
//! The time limit is the original's, in milliseconds by the clock. The code runs in slices of fuel (a count
//! of the instructions it may take); between two slices the clock and Stop are looked at. An
//! interpreter is slower than the original's compiler, so a tool that needs nearly its whole limit there
//! may run out of time here. A `start` function cannot be paused: it is given a little fuel, and is begun
//! again from nothing with more until its time is up, which gives the same result because it can see
//! nothing outside itself. What asks is answered at the limit, or when it stops the call, even if the
//! thread needs a moment more to end.
//!
//! Narrower than the original: the four functions take and give 32-bit whole numbers, a table holds at
//! most 100,000 entries, and calls nest at most 10,000 deep.
use crate::providers::Stop;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};
use wasmi::{CompilationMode, Config, Engine, Instance, Linker, Module, Store, StoreLimits, StoreLimitsBuilder, TrapCode, TypedFunc, TypedResumableCall, WasmParams, WasmResults};

/// The most memory a module may have, in pages of 64 KB.
pub const PAGES: u64 = 256;
const PAGE: usize = 64 * 1024;
const TABLE: usize = 100_000;
const SLICE: u64 = 2_000_000; // some milliseconds of work
const NESTED: usize = 10_000;
const STACK: usize = 8 * 1024 * 1024;
/// How long an answer waits for the thread to end once its time is up.
const LINGER: Duration = Duration::from_millis(50);

/// How a call ended.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum End { Ok(Vec<u8>), Failed(String), Timeout, Stopped }
enum Why { Said(String), Time, Stopped }
/// A call under way.
pub(crate) struct Call { until: Instant, stop: Stop, reply: Receiver<Result<Vec<u8>, Why>> }

/// Begins a call. `held` is dropped when the thread has ended; `wake` is told once there is an answer.
pub(crate) fn start(wasm: Vec<u8>, input: Vec<u8>, timeout_ms: u64, out_max: usize, stop: Stop, held: impl Send + 'static, wake: Option<Sender<()>>) -> Call {
    let (say, reply) = mpsc::channel();
    let until = Instant::now() + Duration::from_millis(timeout_ms);
    let watch = stop.clone();
    let work = move || {
        let got = run(&wasm, &input, out_max, until, &watch);
        drop(held);
        let _ = say.send(got);
        if let Some(w) = wake { let _ = w.send(()); }
    };
    // One that cannot start drops its end of the channel, which is an answer too.
    let _ = std::thread::Builder::new().name("plugin".into()).stack_size(4 * 1024 * 1024).spawn(work);
    Call { until, stop, reply }
}
impl Call {
    /// The end of the call once it has one. It has one at its limit and when it is stopped, whatever the thread does.
    pub fn poll(&self, wait: Duration) -> Option<End> {
        let now = Instant::now();
        let over = if self.stop.stopped() { Some(End::Stopped) } else if now >= self.until { Some(End::Timeout) } else { None };
        let patience = if over.is_some() { LINGER } else { wait.min(self.until - now) };
        match self.reply.recv_timeout(patience) {
            Ok(Ok(_)) if matches!(over, Some(End::Stopped)) => over,
            Ok(Ok(out)) => Some(End::Ok(out)),
            Ok(Err(Why::Said(e))) => Some(End::Failed(e.chars().take(300).collect())),
            Ok(Err(Why::Time)) => Some(End::Timeout),
            Ok(Err(Why::Stopped)) => Some(End::Stopped),
            Err(RecvTimeoutError::Timeout) => over,
            Err(RecvTimeoutError::Disconnected) => Some(End::Failed("The plugin host gave no answer (it may have run out of memory).".into())),
        }
    }
    pub fn stop(&self) { self.stop.stop(); }
}
impl Drop for Call { fn drop(&mut self) { self.stop.stop(); } }

fn said(t: impl Into<String>) -> Why { Why::Said(t.into()) }
/// A trap in the words the original's engine has for it.
fn trap(e: wasmi::Error) -> Why {
    said(match e.as_trap_code() {
        Some(TrapCode::UnreachableCodeReached) => "unreachable",
        Some(TrapCode::MemoryOutOfBounds) => "memory access out of bounds",
        Some(TrapCode::TableOutOfBounds) => "table index is out of bounds",
        Some(TrapCode::IndirectCallToNull | TrapCode::BadSignature) => "null function or function signature mismatch",
        Some(TrapCode::IntegerDivisionByZero) => "divide by zero",
        Some(TrapCode::IntegerOverflow) => "divide result unrepresentable",
        Some(TrapCode::BadConversionToInteger) => "float unrepresentable in integer range",
        Some(TrapCode::StackOverflow) => "Maximum call stack size exceeded",
        _ => return said(format!("The WebAssembly module could not be run: {e}")),
    })
}
fn look(until: Instant, stop: &Stop) -> Result<(), Why> {
    if stop.stopped() { return Err(Why::Stopped); }
    if Instant::now() >= until { return Err(Why::Time); }
    Ok(())
}
fn call<P: WasmParams, R: WasmResults>(store: &mut Store<StoreLimits>, f: &TypedFunc<P, R>, given: P, until: Instant, stop: &Stop) -> Result<R, Why> {
    look(until, stop)?;
    store.set_fuel(SLICE).map_err(trap)?;
    let mut at = f.call_resumable(&mut *store, given).map_err(trap)?;
    loop {
        match at {
            TypedResumableCall::Finished(got) => return Ok(got),
            TypedResumableCall::HostTrap(_) => return Err(said("The plugin failed.")), // it has no host function to trap in
            TypedResumableCall::OutOfFuel(more) => {
                look(until, stop)?;
                store.set_fuel(SLICE.max(more.required_fuel())).map_err(trap)?;
                at = more.resume(&mut *store).map_err(trap)?;
            }
        }
    }
}
/// The module in a memory of its own, with its `start` function run.
fn begin(engine: &Engine, module: &Module, until: Instant, stop: &Stop) -> Result<(Store<StoreLimits>, Instance), Why> {
    let mut fuel = SLICE;
    loop {
        look(until, stop)?;
        let from = Instant::now();
        let limits = StoreLimitsBuilder::new().memory_size(PAGES as usize * PAGE).table_elements(TABLE).instances(1).memories(1).build();
        let mut store = Store::new(engine, limits);
        store.limiter(|l| l);
        store.set_fuel(fuel).map_err(trap)?;
        match Linker::new(engine).instantiate_and_start(&mut store, module) {
            Ok(i) => return Ok((store, i)),
            Err(e) if e.as_trap_code() == Some(TrapCode::OutOfFuel) => {
                let left = until.saturating_duration_since(Instant::now()).as_secs_f64();
                fuel = (fuel as f64 * (left / from.elapsed().as_secs_f64().max(1e-6)).clamp(1.0, 8.0) * 1.1) as u64;
            }
            Err(e) => return Err(trap(e)),
        }
    }
}
fn run(wasm: &[u8], input: &[u8], out_max: usize, until: Instant, stop: &Stop) -> Result<Vec<u8>, Why> {
    let mut how = Config::default();
    how.consume_fuel(true).compilation_mode(CompilationMode::Eager).wasm_multi_memory(false).set_max_recursion_depth(NESTED).set_max_stack_height(STACK).set_max_cached_stacks(0);
    let engine = Engine::new(&how);
    let module = Module::new(&engine, wasm).map_err(|e| said(format!("The WebAssembly module is not valid: {e}")))?;
    if module.imports().len() > 0 { return Err(said("The module asks for imports; plugins get none.")); }
    let (mut store, x) = begin(&engine, &module, until, stop)?;
    let shape = |f: &str| said(format!("The module's {f}() does not take and give what a plugin's does."));
    for f in ["alloc", "run", "out_ptr", "out_len"] { if x.get_func(&store, f).is_none() { return Err(said(format!("The module does not export {f}()."))); } }
    let Some(memory) = x.get_memory(&store, "memory") else { return Err(said("The module does not export its memory.")) };
    let alloc = x.get_typed_func::<i32, i32>(&store, "alloc").map_err(|_| shape("alloc"))?;
    let work = x.get_typed_func::<(i32, i32), i32>(&store, "run").map_err(|_| shape("run"))?;
    let (out_ptr, out_len) = (x.get_typed_func::<(), i32>(&store, "out_ptr").map_err(|_| shape("out_ptr"))?, x.get_typed_func::<(), i32>(&store, "out_len").map_err(|_| shape("out_len"))?);
    let size = i32::try_from(input.len()).map_err(|_| said("The plugin had no room for the input."))?;
    let at = call(&mut store, &alloc, size, until, stop)?;
    let place = at as u32 as usize;
    let room = memory.data_mut(&mut store).get_mut(place..place.saturating_add(input.len())).filter(|_| at != 0);
    room.ok_or_else(|| said("The plugin had no room for the input."))?.copy_from_slice(input);
    let status = call(&mut store, &work, (at, size), until, stop)?;
    if status != 0 { return Err(said(format!("The plugin reported failure ({status})."))); }
    let from = call(&mut store, &out_ptr, (), until, stop)? as u32 as usize;
    let len = call(&mut store, &out_len, (), until, stop)? as u32 as usize;
    if len > out_max { return Err(said(format!("The plugin's output is larger than {out_max} bytes."))); }
    memory.data(&store).get(from..from.saturating_add(len)).map(<[u8]>::to_vec).ok_or_else(|| said("The plugin pointed its output outside its memory."))
}
