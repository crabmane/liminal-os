// Claude chat in the console. Each message the user sends runs as an ordinary agent task, so the broker
// (autonomy levels, approvals, audit) applies exactly as for any other task. The model sees the
// conversation so far as part of the task's goal. Progress steps are stored as they happen, so the
// console shows them live; they hold paths, search terms and counts, never file contents.
const MAX_TEXT = 8000;
const MAX_HISTORY = 12000;
const LIVE = new Set(['queued', 'blocked', 'running', 'verifying']);
const ENDS = new Set(['done', 'failed', 'cancelled', 'interrupted', 'waiting_approval']);
const TOOL_WORDS = { fs_list: 'Listing', fs_read: 'Reading', fs_search: 'Searching for', git_status: 'Checking git status', git_diff: 'Reading the diff of', fs_write: 'Writing', run_tests: 'Running the tests' };

class Chat {
  constructor(k) {
    this.k = k;
    this.db = k.db;
    this.partial = new Map(); // taskId -> reply text streamed so far; kept in memory, never stored
    k.onEvent((e) => this.onEvent(e));
  }

  list(projectId = null) {
    const rows = this.db.prepare(`SELECT c.*, (SELECT text FROM chat_messages m WHERE m.chat_id = c.id AND m.role IN ('user','assistant') ORDER BY m.id DESC LIMIT 1) AS last
      FROM chats c ${projectId == null ? '' : 'WHERE c.project_id = ?'} ORDER BY c.updated_at DESC, c.id DESC LIMIT 200`).all(...(projectId == null ? [] : [projectId]));
    return rows.map((r) => ({ ...r, last: r.last ? r.last.slice(0, 120) : '' }));
  }

  get(chatId) {
    const chat = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId);
    if (!chat) throw new Error(`No chat with id ${chatId}`);
    const messages = this.db.prepare('SELECT id, role, text, task_id, at FROM chat_messages WHERE chat_id = ? ORDER BY id').all(chatId);
    const live = this.liveTask(chatId);
    return { chat, messages, liveTask: live ? { id: live.id, status: live.status, partial: this.partial.get(live.id) ?? null } : null };
  }

  liveTask(chatId) {
    return this.db.prepare(`SELECT t.id, t.status FROM tasks t JOIN chat_messages m ON m.task_id = t.id
      WHERE m.chat_id = ? AND m.role = 'user' AND t.status IN (${[...LIVE].map(() => '?').join(',')}) ORDER BY t.id DESC LIMIT 1`).get(chatId, ...LIVE);
  }

  // The goal the model sees: the new message, after as much of the earlier conversation as fits.
  goalFor(chatId, text) {
    const turns = this.db.prepare("SELECT role, text FROM chat_messages WHERE chat_id = ? AND role IN ('user','assistant') ORDER BY id").all(chatId)
      .map((m) => `${m.role === 'user' ? 'User' : 'Claude'}: ${m.text}`);
    if (!turns.length) return text;
    const kept = [];
    let size = 0;
    for (let i = turns.length - 1; i >= 0; i--) {
      if (size + turns[i].length > MAX_HISTORY) break;
      kept.unshift(turns[i]); size += turns[i].length + 1;
    }
    const omitted = kept.length < turns.length ? '(earlier turns omitted)\n' : '';
    return `Conversation so far (most recent last):\n${omitted}${kept.join('\n')}\n\nThe user now says:\n${text}`;
  }

  send({ chatId = null, projectId, text }) {
    const t = String(text ?? '').trim();
    if (!t || t.length > MAX_TEXT) throw new Error(`Type a message (up to ${MAX_TEXT} characters).`);
    const project = this.k.getProject(projectId);
    if (project.missing) throw new Error(`The folder of ${project.name} is missing.`);
    const now = Date.now();
    if (chatId == null) {
      chatId = Number(this.db.prepare('INSERT INTO chats (project_id, title, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(projectId, t.length > 60 ? `${t.slice(0, 57)}…` : t, now, now).lastInsertRowid);
    } else {
      const c = this.db.prepare('SELECT project_id FROM chats WHERE id = ?').get(chatId);
      if (!c) throw new Error(`No chat with id ${chatId}`);
      if (c.project_id !== projectId) throw new Error('That chat belongs to another project.');
      if (this.liveTask(chatId)) throw new Error('Wait for the current reply, or cancel it.');
    }
    const goal = this.goalFor(chatId, t);
    const msg = Number(this.db.prepare("INSERT INTO chat_messages (chat_id, role, text, at) VALUES (?, 'user', ?, ?)").run(chatId, t, now).lastInsertRowid);
    let task;
    try {
      task = this.k.tasks.create({ kind: 'agent', projectId, options: { goal, chatId, title: t } });
    } catch (err) {
      this.db.prepare('DELETE FROM chat_messages WHERE id = ?').run(msg);
      throw err;
    }
    this.db.prepare('UPDATE chat_messages SET task_id = ? WHERE id = ?').run(task.id, msg);
    this.touch(chatId);
    return { chatId, taskId: task.id };
  }

  remove(chatId) {
    if (this.liveTask(chatId)) throw new Error('Cancel the running reply before deleting this chat.');
    this.db.prepare('DELETE FROM chat_messages WHERE chat_id = ?').run(chatId);
    this.db.prepare('DELETE FROM chats WHERE id = ?').run(chatId);
    this.k.emit('chat.updated', { chatId });
    return true;
  }

  add(chatId, role, text, taskId) {
    this.db.prepare('INSERT INTO chat_messages (chat_id, role, text, task_id, at) VALUES (?, ?, ?, ?, ?)').run(chatId, role, String(text).slice(0, 20000), taskId, Date.now());
    this.touch(chatId);
  }

  touch(chatId) {
    this.db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(Date.now(), chatId);
    this.k.emit('chat.updated', { chatId });
  }

  chatOf(taskId) {
    if (taskId == null) return null;
    const m = this.db.prepare("SELECT chat_id FROM chat_messages WHERE task_id = ? AND role = 'user'").get(taskId);
    return m ? m.chat_id : null;
  }

  onEvent(e) {
    if (e.type === 'chat.updated') return;
    const chatId = this.chatOf(e.taskId);
    if (chatId == null) return;
    const d = e.data ?? {};
    if (e.type === 'task.delta') this.partial.set(e.taskId, String(d.text ?? '').slice(0, 20000));
    else if (e.type === 'task.step' && d.n === 1) this.add(chatId, 'step', 'Thinking…', e.taskId);
    else if (e.type === 'task.progress' && d.phase === 'tool') this.add(chatId, 'step', `${TOOL_WORDS[d.tool] ?? d.tool} ${d.what ?? ''}`.trim(), e.taskId);
    else if (e.type === 'task.progress' && d.phase === 'result') this.add(chatId, 'step', `${d.ok ? '→' : '✗'} ${d.summary}`, e.taskId);
    else if (e.type.startsWith('task.') && ENDS.has(e.type.slice(5))) { this.partial.delete(e.taskId); this.finish(chatId, e.taskId, e.type.slice(5)); }
  }

  // Exactly one reply per turn; a later "done" after approvals adds a short note instead.
  finish(chatId, taskId, status) {
    const t = this.k.tasks.get(taskId);
    const answered = this.db.prepare("SELECT 1 FROM chat_messages WHERE task_id = ? AND role IN ('assistant','notice')").get(taskId);
    if (answered) {
      if (status === 'done' && t.result?.decisions?.length) {
        this.add(chatId, 'notice', `Approvals decided: ${t.result.decisions.map((x) => `#${x.approvalId} ${x.approved ? 'approved' : 'denied'}${x.error ? ` (failed: ${x.error})` : ''}`).join(', ')}.`, taskId);
      } else if (status === 'cancelled') this.add(chatId, 'notice', 'The waiting changes were cancelled.', taskId);
      return;
    }
    const answer = t.result?.answer;
    if (status === 'done') this.add(chatId, 'assistant', answer || '(no answer)', taskId);
    else if (status === 'waiting_approval') {
      if (answer) this.add(chatId, 'assistant', answer, taskId);
      this.add(chatId, 'notice', `Some changes are waiting for your approval in the Approvals tab: ${(t.result?.pendingApprovals ?? []).map((id) => `#${id}`).join(', ')}.`, taskId);
    } else if (status === 'failed') this.add(chatId, 'notice', `Claude could not finish: ${t.error ?? 'unknown error'}`, taskId);
    else if (status === 'cancelled') this.add(chatId, 'notice', 'You cancelled this reply.', taskId);
    else if (status === 'interrupted') this.add(chatId, 'notice', 'The app closed before Claude finished this reply.', taskId);
  }
}

module.exports = { Chat, MAX_TEXT, MAX_HISTORY };
