// Deterministic integer hashing for the city. Every step is 32-bit integer arithmetic, so the same
// seed gives the same blocks in Node, in the window and in the Godot edition (city_gen.gd mirrors
// these three functions and is checked against test/fixtures/city/contract.json).
export function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
export function mix(h, ...values) {
  let x = h >>> 0;
  for (const v of values) {
    x = (x ^ (v | 0)) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    x = (x ^ (x >>> 16)) >>> 0;
  }
  return x;
}
// xorshift32. next() returns an unsigned 32-bit integer; callers take it modulo a small count.
export function rng(state) {
  let s = (state >>> 0) || 0x9e3779b9;
  return () => {
    s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0;
    return s;
  };
}
