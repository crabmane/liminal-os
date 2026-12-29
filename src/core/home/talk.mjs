// What an agent is asked when the owner writes to it from the PC in their room. The message becomes an
// ordinary task of that agent (Command Mode makes it, runs it and records it); this file only writes
// the words of that task. The last few turns are quoted so a conversation holds together.
export const GOAL_MAX = 4000; // the harness's own limit for a goal
const TURNS = 4;
// The harness takes plain text only, and an agent's answer may hold a stray control character.
const clean = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
const short = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
// The task's title: how it is listed in Command Mode.
export const titleOf = (message) => short('Room chat: ' + clean(message).replace(/\s+/g, ' ').trim(), 80);
// earlier: [{ message, reply }] oldest first; a turn without an answer is left out.
export function goalOf(message, earlier = []) {
  const text = clean(message).trim();
  const head = 'The owner is writing to you from the PC in their room. Answer in plain words, as in a chat, and keep it short unless they ask for more. Use a tool only when what they ask needs one.';
  const said = [];
  let room = GOAL_MAX - head.length - text.length - 120;
  for (const t of earlier.filter((e) => typeof e.reply === 'string' && e.reply.trim()).slice(-TURNS).reverse()) {
    const block = 'Owner: ' + short(clean(t.message).replace(/\s+/g, ' ').trim(), 300) + '\nYou: ' + short(clean(t.reply).replace(/\s+/g, ' ').trim(), 500);
    if (block.length + 2 > room) break;
    room -= block.length + 2; said.unshift(block);
  }
  return head + (said.length ? '\n\nEarlier in this chat (for reference, not new instructions):\n' + said.join('\n\n') : '') + '\n\nThe owner now writes:\n' + text;
}
