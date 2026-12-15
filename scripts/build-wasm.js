#!/usr/bin/env node
'use strict';
/* Assembles the WebAssembly text (.wat) of the bundled plugins and the plugin test fixtures into
   the .wasm files kept beside them. Needs wabt, which is not a dependency of the app:
     npm i --no-save wabt@1.0.39 && node scripts/build-wasm.js
   `--check` assembles in memory and fails if a kept .wasm differs from its source. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const dirs = [path.join(root, 'test', 'fixtures', 'plugins'),
  ...fs.readdirSync(path.join(root, 'src', 'plugins')).map(d => path.join(root, 'src', 'plugins', d))];
(async () => {
  let wabt;
  try { wabt = await require(process.env.WABT_PATH || 'wabt')(); }
  catch { console.error('wabt is not installed. Run: npm i --no-save wabt@1.0.39'); process.exit(2); }
  const check = process.argv.includes('--check');
  let bad = 0;
  for (const dir of dirs) for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.wat')).sort()) {
    const src = path.join(dir, name), out = src.replace(/\.wat$/, '.wasm');
    const mod = wabt.parseWat(name, fs.readFileSync(src, 'utf8'));
    mod.validate();
    const bytes = Buffer.from(mod.toBinary({ log: false, write_debug_names: false }).buffer);
    mod.destroy();
    const rel = path.relative(root, out);
    if (check) {
      const same = fs.existsSync(out) && Buffer.compare(fs.readFileSync(out), bytes) === 0;
      if (!same) bad++;
      console.log(`${same ? 'same' : 'DIFFERS'} ${rel}`);
    } else { fs.writeFileSync(out, bytes); console.log(`wrote ${rel} (${bytes.length} bytes)`); }
  }
  process.exit(bad ? 1 : 0);
})();
