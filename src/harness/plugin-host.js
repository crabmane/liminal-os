'use strict';
/* Runs one call of a plugin's WebAssembly tool, in its own process. The harness starts this file
   with Node's permission model on (`--permission`, reading only this file), so nothing here can
   read or write files, start processes or threads, or load native code; the plugin itself is
   WebAssembly instantiated with no imports, so it cannot reach anything outside its own memory.
   If the permission model is not in force, the run is refused: no isolation, no plugin code.
   Protocol: one JSON object on stdin ({ wasm, input } as base64, outMax), one JSON line on stdout. */
const p = process.permission;
const granted = (scope) => { try { return p.has(scope); } catch { return false; } }; // a scope this Node lacks is not granted
// Exactly the launch the harness makes: one read grant (this file) and no other --allow-* flag,
// on the command line or in NODE_OPTIONS.
const allows = process.execArgv.filter(a => a.startsWith('--allow-'));
const isolation = !!p && ['fs.read', 'fs.write', 'child', 'worker', 'addon', 'wasi', 'inspector', 'net'].every(s => !granted(s)) &&
  allows.length === 1 && allows[0].startsWith('--allow-fs-read=') && !/--allow-/.test(process.env.NODE_OPTIONS || '');
const reply = (o, code = 0) => { process.stdout.write(JSON.stringify(o) + '\n', () => process.exit(code)); };
if (!isolation) reply({ ok: false, isolation: false, error: 'The isolation plugin code needs is not in force here, so it was not run.' }, 3);
else {
  const chunks = [];
  process.stdin.on('data', (c) => chunks.push(c));
  process.stdin.on('end', () => {
    try {
      const req = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const mod = new WebAssembly.Module(Buffer.from(req.wasm, 'base64'));
      if (WebAssembly.Module.imports(mod).length) throw Error('The module asks for imports; plugins get none.');
      const x = new WebAssembly.Instance(mod, {}).exports;
      for (const f of ['alloc', 'run', 'out_ptr', 'out_len']) if (typeof x[f] !== 'function') throw Error(`The module does not export ${f}().`);
      if (!(x.memory instanceof WebAssembly.Memory)) throw Error('The module does not export its memory.');
      const input = Buffer.from(req.input, 'base64');
      const at = x.alloc(input.length) >>> 0;
      if (!at || at + input.length > x.memory.buffer.byteLength) throw Error('The plugin had no room for the input.');
      new Uint8Array(x.memory.buffer, at, input.length).set(input);
      const status = x.run(at, input.length);
      if (status !== 0) throw Error(`The plugin reported failure (${status}).`);
      const from = x.out_ptr() >>> 0, len = x.out_len() >>> 0;
      if (len > req.outMax) throw Error(`The plugin's output is larger than ${req.outMax} bytes.`);
      if (from + len > x.memory.buffer.byteLength) throw Error('The plugin pointed its output outside its memory.');
      const output = Buffer.from(x.memory.buffer, from, len).toString('base64');
      reply({ ok: true, isolation: true, output, memoryBytes: x.memory.buffer.byteLength });
    } catch (e) { reply({ ok: false, isolation: true, error: String(e && e.message || e).slice(0, 300) }, 1); }
  });
}
