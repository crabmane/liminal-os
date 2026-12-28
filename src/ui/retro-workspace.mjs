import { createCourt, courtLightKey } from './palm-court.mjs';
import { still } from './map.mjs';
import { currentDisplay } from './comfort.mjs';
import { DESKTOP_GROUPS } from './desktop-panel.mjs';

// Native dialog focus containment. No second app runtime and no app actions
// behind a window title: shortcuts always route into the station's real panels.
export function retroWorkspace({ win, node, button, open, weather, snapshot, blocked, makeCourt = createCourt }) {
  const doc = win.document;
  const desk = doc.getElementById('retro-workspace');
  if (!desk?.showModal || !win.requestAnimationFrame) return;
  const catalog = DESKTOP_GROUPS.flatMap(g => g.entries);
  let raf, timer, observer, z = 2, camera, monitor, display, clock, canvas, scene;
  let lighting;
  let last = 0, elapsed = 0, paused = false, redraw = true, alive = false;

  function dispose() {
    if (!alive) return;
    alive = false;
    win.cancelAnimationFrame(raf);
    win.clearInterval(timer);
    observer?.disconnect();
    scene = null;
    if (canvas) canvas.width = canvas.height = 1;
    desk.replaceChildren();
  }
  function close() {
    if (desk.open) desk.close();
    dispose();
  }
  function launch(id) {
    if (!catalog.some(app => app.id === id)) return;
    close();
    open(id);
  }
  desk.addEventListener('close', () => { if (!desk.open) dispose(); });
  desk.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  win.addEventListener('pagehide', close);

  function frame(time) {
    if (!alive || !desk.open || doc.hidden || camera.hidden || paused || !scene) return;
    if (redraw || time-last >= (currentDisplay().effects === 'full' ? 40 : 100)) {
      if (!still()) elapsed += Math.min(.1,Math.max(0,(time-last)/1000));
      scene.frame(elapsed);
      last = time;
      redraw = false;
    }
    if (!still()) raf = win.requestAnimationFrame(frame);
  }
  function wake() {
    if (!alive || !scene) return;
    win.cancelAnimationFrame(raf);
    if (camera.hidden || doc.hidden) return;
    scene.resize();
    redraw = true;
    if (paused) scene.frame(elapsed);
    else raf = win.requestAnimationFrame(frame);
  }
  doc.addEventListener('visibilitychange', wake);

  function refresh() {
    if (blocked()) return close();
    const { world, jobs, projects, receipts, paused: held } = snapshot();
    const report = [
      'STATION / ' + world, '',
      'Dispatch   ' + (held ? 'PAUSED' : 'ON'),
      'Projects   ' + projects,
      'Jobs       ' + jobs,
      'Receipts   ' + receipts,
    ].join('\n');
    if (monitor.textContent !== report) monitor.textContent = report;
    if (display.textContent !== weather.summary()) display.textContent = weather.summary();
    const next = courtLightKey(doc);
    if (next !== lighting) {
      lighting = next;
      if (scene && (paused || still()) && !camera.hidden && !doc.hidden) scene.frame(elapsed);
    }
    clock.textContent = new Date().toLocaleTimeString();
  }

  function pane(id, label, bar) {
    const box = node('section',null,{class:'retro-window '+id,'aria-label':label});
    const head = node('div',null,{class:'retro-title'});
    const front = () => { box.style.zIndex = String(++z); };
    const toggle = () => {
      box.hidden = !box.hidden;
      tab.setAttribute('aria-pressed',String(!box.hidden));
      if (box.hidden) tab.focus();
      else { front(); minimize.focus(); }
      if (id === 'court') wake();
    };
    const tab = button(label,toggle);
    tab.setAttribute('aria-pressed','true');
    const minimize = button('−',toggle);
    minimize.setAttribute('aria-label','Minimize '+label);
    const zoom = button('□',() => {
      box.classList.toggle('zoom');
      front();
      zoom.setAttribute('aria-pressed',String(box.classList.contains('zoom')));
    });
    zoom.setAttribute('aria-label','Maximize or restore '+label);
    head.append(node('strong',label), minimize, zoom);
    box.append(head);
    bar.append(tab);
    box.addEventListener('pointerdown',front);
    box.addEventListener('focusin',front);
    let drag;
    head.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button') || box.classList.contains('zoom')) return;
      head.setPointerCapture(e.pointerId);
      drag = {x:e.clientX-box.offsetLeft,y:e.clientY-box.offsetTop};
    });
    head.addEventListener('pointermove',e => {
      if (!drag || !head.hasPointerCapture(e.pointerId)) return;
      box.style.left = Math.max(0,Math.min(desk.clientWidth-box.offsetWidth,e.clientX-drag.x))+'px';
      box.style.top = Math.max(0,Math.min(desk.clientHeight-85,e.clientY-drag.y))+'px';
    });
    head.addEventListener('lostpointercapture',() => { drag = null; });
    desk.append(box);
    return box;
  }

  function show(pins = []) {
    if (desk.open || blocked()) return false;
    lighting = courtLightKey(doc);
    elapsed = 0;
    paused = false;
    alive = true;
    const shortcuts = node('nav',null,{'aria-label':'Station shortcuts',class:'retro-icons'});
    const bar = node('div',null,{class:'retro-bar'});
    const menu = node('nav',null,{class:'retro-start','aria-label':'Applications',hidden:true});
    const start = button('Start',() => {
      menu.hidden = !menu.hidden;
      start.setAttribute('aria-expanded',String(!menu.hidden));
    });
    start.setAttribute('aria-expanded','false');
    bar.append(start);
    for (const app of catalog) menu.append(button(app.label,()=>launch(app.id)));
    for (const id of [...new Set([...pins,'worlds','memory','command','settings','server'])].slice(0,7)) {
      const app = catalog.find(a => a.id === id);
      if (!app) continue;
      const icon = button(app.label,()=>launch(app.id));
      icon.prepend(node('span',app.code,{'aria-hidden':'true'}));
      shortcuts.append(icon);
    }
    desk.append(shortcuts,menu);
    camera = pane('court','Palm Court',bar);
    canvas = node('canvas',null,{'aria-label':'Palm Court · rendered mall camera'});
    const pause = button('Pause',() => {
      paused = !paused;
      pause.textContent = paused ? 'Resume' : 'Pause';
      wake();
    });
    pause.hidden = still();
    camera.append(canvas,pause);
    const system = pane('terminal','Station',bar);
    monitor = node('pre');
    system.append(monitor,button('Command Mode',()=>launch('command')));
    const sky = pane('forecast','Weather',bar);
    display = node('p');
    sky.append(display,button('Comfort and display',()=>launch('settings')));
    clock = node('time');
    const crt = button('CRT',() => {
      desk.classList.toggle('scan');
      crt.setAttribute('aria-pressed',String(desk.classList.contains('scan')));
    });
    crt.setAttribute('aria-pressed',String(desk.classList.contains('scan')));
    bar.append(crt,clock,button('Return',close));
    desk.append(bar);
    desk.showModal();
    start.focus();
    try {
      scene = makeCourt(canvas);
      observer = new win.ResizeObserver(wake);
      observer.observe(canvas);
      wake();
    } catch {
      scene = null;
      pause.hidden = true;
      canvas.replaceWith(node('p','Camera unavailable. Return to use the map.'));
    }
    timer = win.setInterval(refresh,1000);
    refresh();
    return true;
  }
  return { show, active:()=>!!desk.open };
}
