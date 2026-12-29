// "Performance profile" at the top of Comfort and display. What it last did is kept here, so a
// redraw of the panel does not lose it. It is dropped on the next change and when the panel is reopened.
const notices = new WeakMap(), views = new WeakMap();

// The section is filled when this computer has been read, so the rest of the panel never waits for
// it. `refresh` reads again after a choice elsewhere on the panel.
export function profileSection({ call, say, node, button, row, text, onApplied }) {
  const set = node('fieldset', null, { 'data-setting': 'profile', class: 'profiles' });
  let view = views.get(call);
  // One legend and one status line for the life of the section: screen readers announce text that
  // changes in a node they already know, not a new node that arrives filled.
  const legend = node('legend', 'Performance profile'), body = node('div');
  const status = node('p', '', { id: 'profile-status', role: 'status', tabindex: '-1' });
  const was = notices.get(call);
  if (was && !was.sections.some((s) => s.isConnected)) notices.delete(call);
  else was?.sections.push(set);
  async function load() {
    try {
      const got = await call('profileGet');
      if (!got?.profiles) throw Error('no profiles');
      views.set(call, view = got);
      draw();
    } catch { views.delete(call); body.replaceChildren(text('Performance profiles are not available.', true)); }
  }

  const run = async (name, arg, words) => {
    try {
      const done = await call(name, arg);
      views.set(call, view = done.view ?? done);
      if (words) notices.set(call, { words: `${done.held ? words.replace(/ is set\.$/, ' is set, except for the city’s graphics.') : words} ${done.changed.length ? done.changed.join('. ') + '.' : 'Nothing had to change.'}`, current: view.current, sections: [set] });
      else notices.delete(call);
      await onApplied?.();
    } catch (e) { say(e.message); }
    draw();
  };
  function draw() {
    const had = set.contains(document.activeElement) ? document.activeElement.id : null;
    const parts = [];
    const mine = view.profiles.find((p) => p.id === view.current);
    parts.push(text(mine ? `Your settings match: ${mine.name}.` : 'Your settings are custom: they match no profile.'),
      text('A profile changes effects, the colony map, the city’s graphics and street scenery, and agent tasks at once. It never changes motion, light, size, sound or pins. Nothing is applied until you press its button.', true));
    if (view.lowPower) parts.push(text('A low-power session keeps its own settings. Start the app normally to use a profile.', true));
    if (view.damaged) parts.push(text('The saved number of agent tasks is damaged and was left alone; 2 is used.', true));
    if (!view.recommendation) parts.push(text('This computer’s readings were not available, so no profile is recommended.', true));
    for (const p of view.profiles) {
      const entry = node('div', null, { 'data-profile': p.id });
      const marks = [p.id === view.current && 'Your settings now.',
        p.id === view.recommendation?.id && `Recommended for this computer: ${view.recommendation.reason}`].filter(Boolean);
      entry.append(node('strong', p.name), text(p.line, true), ...marks.map((m) => text(m)));
      if (p.id !== 'headless') {
        const use = button('Use ' + p.name, () => run('profileSet', p.id, `${p.name} is set.`));
        use.id = 'profile-' + p.id; use.disabled = view.lowPower;
        entry.append(row(use));
      }
      parts.push(entry);
    }
    const label = node('label', 'Agent tasks at once', { for: 'profile-tasks' });
    const select = node('select', null, { id: 'profile-tasks', 'aria-label': 'Agent tasks at once' });
    for (let n = 1; n <= 8; n++) select.append(node('option', String(n), { value: String(n), selected: n === view.tasks }));
    select.addEventListener('change', () => run('tasksSet', Number(select.querySelector('option:checked')?.value ?? select.value)));
    label.append(select);
    parts.push(label);
    if (view.undo) {
      const undo = button('Undo the last profile change', () => run('profileUndo', undefined, 'The last profile change is undone.'));
      undo.id = 'profile-undo';
      parts.push(row(undo));
    }
    body.replaceChildren(...parts);
    const notice = notices.get(call), words = notice?.current === view.current ? notice.words : '';
    if (status.textContent !== words) status.textContent = words;
    // A control that is gone (Undo) hands the keyboard to the status line, where Enter does nothing.
    if (had) (set.querySelector('#' + had) ?? status).focus?.();
  }
  set.append(legend, body, status);
  if (view) draw(); else body.append(text('Reading this computer…', true));
  const read = () => load().catch(() => {}); // the panel may be gone by the time the answer arrives
  set.refresh = () => { notices.delete(call); status.textContent = ''; return read(); };
  read();
  return set;
}
