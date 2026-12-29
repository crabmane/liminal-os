// Letters for the signs, plates and notes of a room: three dots wide and five high, as flat rectangles
// both views can draw. Each letter is five digits, one a row from the top, each the row's three dots as
// a number from 0 to 7. Letters are drawn as capitals; one there is no picture for is an empty frame.
const SET = { A: 25755, B: 65656, C: 34443, D: 65556, E: 74647, F: 74644, G: 34553, H: 55755, I: 72227, J: 11152, K: 55655, L: 44447, M: 57755, N: 65555, O: 25552, P: 65644, Q: 25563, R: 65655, S: 34216, T: 72222, U: 55557, V: 55552, W: 55775, X: 55255, Y: 55222, Z: 71247,
  0: 75557, 1: 26227, 2: 61247, 3: 61216, 4: 55711, 5: 74616, 6: 34757, 7: 71122, 8: 75757, 9: 75716, '.': '00002', ',': '00024', '!': 22202, '?': 61202, "'": 22000, '’': 22000, '-': '00700', ':': '02020', ';': '02024', '/': 11244, '&': 25253, '+': '02720', '#': 57575, '*': '05250', '(': 12221, ')': 42224, '"': 55000, '=': '07070', _: '00007', '%': 51245, '<': 12421, '>': 42124, '♥': 57720, ' ': '00000' };
const rowsOf = (ch) => String(SET[ch] ?? 75557).split('').map(Number);
// Words over as many lines as let the letters be largest on a board w by h.
function lines(text, w, h) {
  const words = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(' ').filter(Boolean);
  let best = null;
  for (let wide = Math.max(1, ...words.map((o) => Math.min(12, o.length))); wide <= 60; wide++) {
    const out = [''];
    for (const word of words) for (let part = word; part; ) { const piece = part.slice(0, wide), last = out.length - 1; if (!out[last]) out[last] = piece; else if (out[last].length + 1 + piece.length <= wide) out[last] += ' ' + piece; else out.push(piece); part = part.slice(wide); }
    const cols = Math.max(...out.map((l) => l.length)) * 4 - 1, dot = Math.min(w / cols, h / (out.length * 6 - 1));
    if (!best || dot > best.dot + 1e-9) best = { dot, out };
    if (out.length === 1) break;
  }
  return best;
}
// [x, y, width, height] for every run of dots, x from the middle of the board, y from its foot.
export function letterRects(text, w, h) {
  if (!text?.trim()) return [];
  const { dot, out } = lines(text, w, h), high = (out.length * 6 - 1) * dot, rects = [];
  out.forEach((line, n) => {
    const left = -(line.length * 4 - 1) * dot / 2, top = h / 2 + high / 2 - n * 6 * dot;
    [...line].forEach((ch, i) => rowsOf(ch).forEach((row, r) => { for (let c = 0; c < 3;) { if (!(row & (4 >> c))) { c++; continue; } let e = c; while (e < 3 && row & (4 >> e)) e++; rects.push([left + (i * 4 + c) * dot, top - (r + 1) * dot, (e - c) * dot, dot]); c = e; } }));
  });
  return rects;
}
