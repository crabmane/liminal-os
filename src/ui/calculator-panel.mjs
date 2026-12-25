// Local arithmetic only. The grammar is intentionally small; no interpreted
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

export function calculatorPanel({ node, text, row, button, isCurrent, registerCleanup }) {
  const out = node('section', null, { class: 'station-calculator', 'aria-label': 'Local calculator' });
  const field = node('input', null, { id: 'calculator-expression', type: 'text', maxlength: CALCULATOR_LIMITS.characters,
    autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'calculator-help' });
  const result = node('p', 'No calculation yet.', { role: 'status', 'aria-live': 'polite', 'data-calculator-result': 'true' });
  const form = node('form');
  const submit = node('button', 'Calculate', { type: 'submit', class: 'primary' });
  const current = () => out.isConnected && isCurrent();
  const reset = () => {
    field.removeAttribute('aria-invalid');
    result.textContent = 'No calculation yet.';
  };
  registerCleanup(() => { field.value = ''; reset(); });
  const clear = button('Clear', () => {
    if (!current()) return;
    field.value = ''; reset(); field.focus();
  });
  clear.setAttribute('type', 'button');
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!current()) return;
    try {
      const value = calculate(field.value);
      field.removeAttribute('aria-invalid');
      result.textContent = 'Result: ' + String(value);
    } catch (err) {
      field.setAttribute('aria-invalid', 'true');
      result.textContent = 'Error: ' + err.message;
    }
  });
  field.addEventListener('input', () => { if (current()) reset(); });
  form.append(node('label', 'Arithmetic expression', { for: 'calculator-expression' }), field, row(submit, clear));
  out.append(text('An offline personal calculator. Type an expression and press Enter or Calculate. Nothing is saved or sent.', true),
    node('p', 'Use decimal numbers, + − * / × ÷ and parentheses, up to 256 characters and 32 levels. Results use ordinary binary floating-point rounding (not exact financial arithmetic); magnitude is limited to 1e100.', { id: 'calculator-help', class: 'muted' }),
    form, result);
  return out;
}
