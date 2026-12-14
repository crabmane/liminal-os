// Remembers the named globals and puts them back when the test ends, so no later test in the same
// file runs against a window or document it did not make.
export function keepGlobals(t, ...names) {
  const saved = names.map((name) => [name, Object.hasOwn(globalThis, name), globalThis[name]]);
  t.after(() => {
    for (const [name, had, value] of saved) { if (had) globalThis[name] = value; else delete globalThis[name]; }
  });
}

// Puts a linkedom document on globalThis for one test only.
export function useDocument(t, document) {
  keepGlobals(t, 'document');
  globalThis.document = document;
  return document;
}
