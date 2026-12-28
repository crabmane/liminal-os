// The picture behind "End shift and quit": the workspace draws back onto the lobby's directory board,
// the ceiling strips go out one after another, and the lift doors close on a brass seam. Drawing only.
// It holds no timer that can quit the app and reads nothing about the user's work.
const W = 320, H = 180;
export const BOARD = Object.freeze({ x: 129, y: 56, w: 62, h: 43 });
const box = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`;
const shape = (points, fill, extra = '') => `<polygon points="${points}" fill="${fill}"${extra}/>`;
const many = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');

// Ceiling strips from the nearest to the one above the board: y, height, half width.
const STRIPS = [[3, 5, 128], [12.5, 4, 106], [20.5, 3, 88], [26.5, 2.4, 74], [31.2, 1.8, 63]];
const strip = ([y, h, half], i) => `<g class="departure-strip" data-strip="${i}">${shape(
  `${160 - half - 9},${y - 2} ${160 + half + 9},${y - 2} ${160 + half - 3},${y + h + 2.4} ${160 - half + 3},${y + h + 2.4}`, '#dfe8d2', ' opacity=".18"')}${shape(
  `${160 - half},${y} ${160 + half},${y} ${160 + half - 6},${y + h} ${160 - half + 6},${y + h}`, '#f4f3e2')}${box(
  160 - half * .7, 164 - i * 9.5, half * 1.4, 1.6, '#e6ecd8', ' opacity=".13"')}</g>`;

// One leaf of the lift door, drawn closed: `edge` is where it meets the other one.
const leaf = (x, edge) => `${box(x, 0, 164, H, '#29231f')}${many(10, (i) => box(x + 6 + i * 16, 0, 1, H, i % 2 ? '#352d27' : '#211c19'))}${
  box(x, 118, 164, 1.4, '#7d5a2e')}${box(x, 122, 164, .8, '#5d4423')}${box(edge, 0, 2.4, H, '#8f6733')}`;

const ROWS = [['12', 26], ['09', 19], ['07', 30], ['04', 22], ['01', 27]];
const PICTURE = `
<defs>
  <pattern id="departure-tile" width="8" height="8" patternUnits="userSpaceOnUse">${box(0, 0, 8, 8, '#4d675c')}${box(.6, .6, 6.8, 6.8, '#5f7c70')}${box(.6, .6, 6.8, 1.2, '#6d8a7d')}</pattern>
  <pattern id="departure-side" width="8" height="8" patternUnits="userSpaceOnUse">${box(0, 0, 8, 8, '#3b5047')}${box(.6, .6, 6.8, 6.8, '#496258')}</pattern>
  <radialGradient id="departure-warm"><stop offset="0" stop-color="#ffcf7d" stop-opacity=".62"/><stop offset="1" stop-color="#ffcf7d" stop-opacity="0"/></radialGradient>
  <radialGradient id="departure-lit"><stop offset="0" stop-color="#fff0c4" stop-opacity=".5"/><stop offset="1" stop-color="#fff0c4" stop-opacity="0"/></radialGradient>
  <linearGradient id="departure-seam"><stop offset="0" stop-color="#f0b95a" stop-opacity="0"/><stop offset=".5" stop-color="#ffe2a0"/><stop offset="1" stop-color="#f0b95a" stop-opacity="0"/></linearGradient>
</defs>
<g fill-rule="evenodd">
  ${shape('-60,-34 380,-34 236,37 84,37', '#2d3733')}
  ${many(5, (i) => shape(`${-60 + i * 88},-34 ${-58.6 + i * 88},-34 ${84.6 + i * 30.4},37 ${84 + i * 30.4},37`, '#232b28'))}
  ${STRIPS.map(strip).join('')}
  ${shape('-60,-34 84,37 84,116 -60,214', 'url(#departure-side)')}${shape('380,-34 236,37 236,116 380,214', 'url(#departure-side)')}
  <path fill="url(#departure-tile)" d="M84 37H236V116H84ZM${BOARD.x} ${BOARD.y}V${BOARD.y + BOARD.h}H${BOARD.x + BOARD.w}V${BOARD.y}Z"/>
  ${box(84, 37, 152, 2, '#27312d')}${box(84, 107, 152, 1.6, '#96703a')}${box(84, 109.4, 152, 6.6, '#33463e')}
  ${shape('84,116 236,116 380,214 -60,214', '#18201d')}
  ${many(6, (i) => box(84 - 13 * i * (1 + i * .16), 119 + i * i * 2.1, 152 + 26 * i * (1 + i * .16), .7, '#24302b'))}
  ${many(5, (i) => shape(`${99 + i * 30.4},116 ${99.7 + i * 30.4},116 ${28 + i * 67},214 ${26 + i * 67},214`, '#222d29'))}
</g>
<rect class="departure-shade" x="-60" y="-40" width="440" height="260" fill="#04070a"/>
<g>
  ${box(203, 98, 30, 3, '#6a4728')}${box(205, 101, 26, 15, '#472f1c')}${box(207, 103, 22, 5, '#563a23')}
  <circle cx="222" cy="93" r="27" fill="url(#departure-warm)"/>
  ${box(221.2, 90, 1.6, 7, '#a8793c')}${box(219, 97, 6, 1.2, '#a8793c')}${shape('218,91 226,91 224,85.6 220,85.6', '#ffd98c')}
  ${box(90, 105, 27, 2.4, '#5b3e25')}${box(92, 107.4, 2, 8.6, '#3d2918')}${box(113, 107.4, 2, 8.6, '#3d2918')}
</g>
<g>
  <ellipse class="departure-glow" cx="160" cy="78" rx="68" ry="46" fill="url(#departure-lit)" mask="url(#departure-hole)"/>
  <mask id="departure-hole">${box(-60, -40, 440, 260, '#fff')}${box(BOARD.x, BOARD.y, BOARD.w, BOARD.h, '#000')}</mask>
  <path fill="#9a7038" fill-rule="evenodd" d="M126 46H194V102H126ZM${BOARD.x} ${BOARD.y}V${BOARD.y + BOARD.h}H${BOARD.x + BOARD.w}V${BOARD.y}Z"/>
  ${box(126, 46, 68, 1, '#d3a35a')}${box(126, 101, 68, 1, '#5f431f')}${box(129, 48.6, 62, 5.6, '#1c1712')}
  <text x="160" y="53" text-anchor="middle" font-size="4.6" letter-spacing="1.1" fill="#f3cf87">DIRECTORY</text>
  <g class="departure-face">${box(BOARD.x, BOARD.y, BOARD.w, BOARD.h, '#f2e6c2')}${box(BOARD.x, BOARD.y, BOARD.w, 1, '#c9b27c')}${ROWS.map(([floor, width], i) =>
    `<text x="133" y="${64 + i * 7.6}" font-size="4.8" fill="#3b2c18">${floor}</text>${box(143, 61.4 + i * 7.6, width, 1.8, i === 4 ? '#8a3d22' : '#6d5a38')}${box(182, 61.4 + i * 7.6, 5, 1.8, '#a48f5f')}`).join('')}</g>
  ${box(131, 119, 58, 13, '#f2e6c2', ' opacity=".1"')}${box(137, 133, 46, 7, '#f2e6c2', ' opacity=".05"')}
</g>
<g class="departure-door" data-door="left">${leaf(-4, 157.6)}</g>
<g class="departure-door" data-door="right">${leaf(160, 160)}</g>
<rect class="departure-seam" x="150" y="0" width="20" height="180" fill="url(#departure-seam)"/>`;

// Where the board sits when the picture fills a window of this size, and how far in the scene starts:
// close enough for the board to fill the window, so the first frame is the workspace as it was.
export function framing(width, height) {
  const unit = Math.max(width / W, height / H);
  return {
    zoom: Math.max(width / (BOARD.w * unit), height / (BOARD.h * unit)),
    x: (BOARD.x + BOARD.w / 2 - W / 2) * unit + width / 2,
    y: (BOARD.y + BOARD.h / 2 - H / 2) * unit + height / 2,
  };
}

export function departureStage(workspace, { width, height }) {
  const el = document.createElement('div');
  el.className = 'departure-stage';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges">${PICTURE}</svg>`;
  const phase = (name) => { el.dataset.phase = name; };
  const at = framing(width, height), cx = width / 2, cy = height / 2;
  const place = (x, y, scale) => `translate(${x}px, ${y}px) scale(${scale})`;
  const before = workspace.map((part) => [part, part.style.transform, part.style.transformOrigin, part.style.transition]);
  const restore = () => {
    for (const [part, transform, origin, transition] of before) Object.assign(part.style, { transform, transformOrigin: origin, transition });
  };
  return {
    el,
    // The one picture shown when movement is unwanted: lights down, doors half closed, directory lit.
    still() { phase('still'); },
    begin() {
      phase('live');
      Object.assign(el.style, { transformOrigin: `${at.x}px ${at.y}px`, transform: place(cx - at.x, cy - at.y, at.zoom) });
      for (const part of workspace) {
        const r = part.getBoundingClientRect();
        Object.assign(part.style, { transformOrigin: `${cx - r.left}px ${cy - r.top}px`, transform: place(0, 0, 1) });
      }
      void el.offsetWidth; // the first position has to be drawn before the move away from it
    },
    back() {
      const move = 'transform 1.9s cubic-bezier(.45,.05,.25,1)';
      phase('back');
      Object.assign(el.style, { transition: move, transform: place(0, 0, 1) });
      for (const part of workspace) Object.assign(part.style, { transition: move, transform: place(at.x - cx, at.y - cy, 1 / at.zoom) });
    },
    dark() { phase('dark'); },
    remove() { restore(); el.remove(); },
  };
}
