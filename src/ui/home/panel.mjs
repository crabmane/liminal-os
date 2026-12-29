// The console's page for the owner's room: what it is, and the way in.
export async function homePanel({ call, enterHome, node, button, row, text }) {
  const out = node('div', null, { class: 'home-page' });
  let state = null, why = '';
  try { state = await call('homeState'); } catch (e) { why = e.message; }
  out.append(text('A room of your own, in 2D or in 3D. Furnish it as you like, paint its walls, hang your own pictures, and sit down at the PC to chat with your AI agents. Nothing in the room starts work by itself.'),
    row(button('Go to your room', () => enterHome(), true), button('Straight to the PC', () => enterHome({ atPc: true }))));
  if (state) { const n = state.room.things.length; out.append(text(`${state.room.name}: ${state.room.size.w} by ${state.room.size.d} m, ${n} thing${n === 1 ? '' : 's'}, ${state.pictures.length} picture${state.pictures.length === 1 ? '' : 's'} and ${state.notes.length} note${state.notes.length === 1 ? '' : 's'} of yours. It belongs to this world and is in its backup.`, true)); }
  else out.append(text(why));
  return out;
}
