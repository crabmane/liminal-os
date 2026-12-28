import { currentDisplay } from './comfort.mjs';
import { still } from './map.mjs';
import { createCourt, courtLightKey } from './palm-court.mjs';

// Runs on the station's existing clock. No desktop-wide input monitoring,
// saved timestamps, separate timers, or animation loops while the desk is in use.
export function idleCourt(win, blocked, makeScene = createCourt) {
  const doc = win.document, dialog = doc.getElementById('idle-court');
  if (!dialog?.showModal || !win.requestAnimationFrame) return;
  const canvas = dialog.querySelector('canvas');
  const now = () => win.performance.now();
  let last = now(), scene, start, next, raf, calm, lighting;
  let wakeKey, pointerWake = false, wheelUntil = 0;
  const unavailable = () => doc.hidden || !doc.hasFocus() || blocked();

  function wake() {
    last = now();
    if (!dialog.open) return;
    win.cancelAnimationFrame(raf);
    dialog.close(); // native focus restoration
    scene = null;
    canvas.width = canvas.height = 1;
  }

  function animate(time) {
    if (!dialog.open || calm) return;
    if (time >= next) {
      scene.frame((time - start) / 1000);
      const interval = 1000 / (currentDisplay().effects === 'balanced' ? 15 : 30);
      next = time + interval - (time - next) % interval;
    }
    raf = win.requestAnimationFrame(animate);
  }

  function preview() {
    if (dialog.open || unavailable()) return false;
    try {
      dialog.showModal();
      scene = makeScene(canvas);
      start = next = now();
      calm = still();
      lighting = courtLightKey(doc);
      scene.frame(0);
      if (!calm) raf = win.requestAnimationFrame(animate);
      return true;
    } catch {
      // A missing canvas context must never lock the operator out.
      wake();
      return false;
    }
  }

  function tick() {
    if (unavailable()) return wake();
    if (dialog.open) {
      if (calm !== still()) return wake();
      if (!calm) return;
      const nextLight = courtLightKey(doc);
      if (lighting !== nextLight) {
        lighting = nextLight;
        scene.frame(0);
      }
      return;
    }
    const minutes = currentDisplay().idleMinutes;
    if (minutes > 0 && now() - last >= minutes * 60000) preview();
  }

  function input(e) {
    // Enter can open the preview on keydown. Its release isn't a wake key.
    if (e.type === 'keyup' && !wakeKey) return;
    if (e.type === 'pointermove' && e.movementX === 0 && e.movementY === 0) return;
    last = now();
    // Suppress the rest of a consumed gesture, even after focus has returned
    // to a button or a text field. A fresh press starts a new gesture.
    if (e.type === 'keydown' && !e.repeat) wakeKey = null;
    if (e.type === 'pointerdown' || e.type === 'keydown') pointerWake = false;
    const repeat = wakeKey && e.code === wakeKey && (e.type === 'keyup' || e.repeat);
    const trailing = pointerWake && ['pointerup','click','auxclick','contextmenu'].includes(e.type);
    if (!dialog.open && !repeat && !trailing && !(e.type === 'wheel' && last < wheelUntil)) return;
    if (e.type === 'keydown') wakeKey = e.code;
    if (e.type === 'keyup') wakeKey = null;
    if (e.type === 'pointerdown') pointerWake = true;
    if (e.type === 'click' || e.type === 'auxclick') pointerWake = false;
    if (e.type === 'wheel') wheelUntil = last + 180;
    e.preventDefault();
    e.stopImmediatePropagation();
    wake();
  }

  for (const type of ['keydown','keyup','pointermove','pointerdown','pointerup','wheel','click','auxclick','contextmenu']) {
    win.addEventListener(type, input, { capture: true, passive: false });
  }
  for (const type of ['blur','focus','pagehide']) win.addEventListener(type, wake);
  doc.addEventListener('visibilitychange', wake);
  dialog.addEventListener('cancel', e => { e.preventDefault(); wake(); });
  win.addEventListener('resize', () => {
    if (!scene) return;
    scene.resize();
    scene.frame(calm ? 0 : (now() - start) / 1000);
  });
  return { tick, wake, preview };
}
