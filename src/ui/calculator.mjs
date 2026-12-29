// Arithmetic shared with the staged local calculator (5ba5931). The grammar is intentionally small; no interpreted
// JavaScript, model, storage, IPC or other authority exists in this panel.
export const CALCULATOR_LIMITS = Object.freeze({ characters: 256, nesting: 32, magnitude: 1e100 });
const errors = Object.freeze({
  malformed: 'Enter a valid arithmetic expression.',
  length: 'Use at most 256 characters.',
  nesting: 'Use at most 32 nested parentheses or unary signs.',
  zero: 'Cannot divide by zero.',
  overflow: 'The number is outside the supported range (absolute value at most 1e100).',
  underflow: 'The value is too small to represent.',
});
function fail(code) { throw new Error(errors[code]); }
function bounded(value) {
  if (!Number.isFinite(value) || Math.abs(value) > CALCULATOR_LIMITS.magnitude) fail('overflow');
  return value === 0 ? 0 : value;
}
export function calculate(input) {
  if (typeof input !== 'string') fail('malformed');
  if (input.length > CALCULATOR_LIMITS.characters) fail('length');
  // Deliberately only ASCII spaces/tabs, decimal digits, dots, signs,
  // parentheses and the explicit arithmetic operator symbols.
  let pos = 0;
  const skip = () => { while (input[pos] === ' ' || input[pos] === '\t') pos++; };
  const peek = () => { skip(); return input[pos]; };
  function factor(depth) {
    if (depth > CALCULATOR_LIMITS.nesting) fail('nesting');
    const c = peek();
    if (c === '+' || c === '-' || c === '−') {
      pos++;
      const value = factor(depth + 1);
      return bounded(c === '+' ? value : -value);
    }
    if (c === '(') {
      pos++;
      const value = sum(depth + 1);
      if (peek() !== ')') fail('malformed');
      pos++;
      return value;
    }
    // One decimal literal at the current position. No exponent, hexadecimal,
    // implicit multiplication, identifiers or extra unmatched characters.
    const literal = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)/.exec(input.slice(pos))?.[0];
    if (!literal) fail('malformed');
    pos += literal.length;
    const number = bounded(Number(literal));
    if (number === 0 && /[1-9]/.test(literal)) fail('underflow');
    return number;
  }
  function product(depth) {
    let left = factor(depth);
    for (;;) {
      const c = peek();
      if (!['*', '/', '×', '÷'].includes(c)) return left;
      pos++;
      const right = factor(depth);
      const divide = c === '/' || c === '÷';
      if (divide && right === 0) fail('zero');
      const result = bounded(divide ? left / right : left * right);
      if (result === 0 && left !== 0 && right !== 0) fail('underflow');
      left = result;
    }
  }
  function sum(depth) {
    let left = product(depth);
    for (;;) {
      const c = peek();
      if (c !== '+' && c !== '-' && c !== '−') return left;
      pos++;
      const right = product(depth);
      left = bounded(c === '+' ? left + right : left - right);
    }
  }
  const result = sum(0);
  if (peek() !== undefined) fail('malformed');
  return result;
}


const units = Object.freeze({
  mm: ['length', .001], cm: ['length', .01], m: ['length', 1], km: ['length', 1000],
  in: ['length', .0254], ft: ['length', .3048], yd: ['length', .9144], mi: ['length', 1609.344],
  mg: ['mass', .000001], g: ['mass', .001], kg: ['mass', 1], oz: ['mass', .028349523125], lb: ['mass', .45359237],
  B: ['data', 1], kB: ['data', 1000], MB: ['data', 1e6], GB: ['data', 1e9], TB: ['data', 1e12],
  KiB: ['data', 1024], MiB: ['data', 2**20], GiB: ['data', 2**30], TiB: ['data', 2**40],
  C: ['temperature', 1, 273.15], F: ['temperature', 5/9, 273.15 - 32*5/9], K: ['temperature', 1, 0],
});
// Explicit prefix keeps expressions separate from search terms and destinations.
export function commandCalculation(query) {
  if (typeof query !== 'string' || !/^[ \t]*=/.test(query)) return null;
  try {
    if (query.length > CALCULATOR_LIMITS.characters) fail('length');
    const expression = query.replace(/^[ \t]*=/, '');
    const conversion = /^(.+?)[ \t]+([A-Za-z]+)[ \t]+to[ \t]+([A-Za-z]+)[ \t]*$/.exec(expression);
    if (!conversion) return { ok: true, text: 'Result: ' + calculate(expression) };
    const [, number, from, to] = conversion;
    const a = Object.hasOwn(units, from) && units[from], b = Object.hasOwn(units, to) && units[to];
    if (!a || !b || a[0] !== b[0]) return { ok: false, text: 'Error: choose compatible supported units.' };
    const n = calculate(number);
    let value;
    if (from === to) value = n;
    else if (a[0] === 'temperature') value = bounded((bounded(n*a[1] + a[2]) - b[2])/b[1]);
    else {
      value = bounded(n * (a[1]/b[1]));
      if (value === 0 && n !== 0) fail('underflow');
    }
    // Display decimal rounding appropriate for unit conversions; arithmetic itself retains the staged parser's Number result.
    return { ok: true, text: 'Result: ' + Number(value.toPrecision(15)) + ' ' + to };
  } catch (e) {
    return { ok: false, text: 'Error: ' + e.message };
  }
}
