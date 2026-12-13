// Which kernel events become Windows notifications (spec §31), and quiet hours.
// Kept free of Electron so it can be tested with plain Node.

// "22-7" → quiet from 22:00 until 07:00. Empty or invalid → never quiet.
function inQuietHours(spec, date = new Date()) {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(spec || '');
  if (!m) return false;
  const [from, to] = [Number(m[1]), Number(m[2])];
  if (from > 23 || to > 23 || from === to) return false;
  const h = date.getHours();
  return from < to ? h >= from && h < to : h >= from || h < to;
}

const short = (s, n = 140) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// Returns { title, body } or null. `k` is the kernel (used to look up the task or goal).
function notificationFor(e, k) {
  try {
    switch (e.type) {
      case 'approval.requested':
        return { title: 'LIMINAL OS · approval needed', body: short(e.data.preview || e.data.tool) };
      case 'task.failed': {
        const t = k.tasks.get(e.taskId);
        return { title: 'LIMINAL OS · task failed', body: short(`${t.title}: ${t.error ?? ''}`) };
      }
      case 'task.done': {
        const t = k.tasks.get(e.taskId);
        if (t.kind !== 'agent' || t.goal_id) return null; // goal steps report through their goal
        return { title: 'LIMINAL OS · Claude finished', body: short(`${t.title}. ${t.result?.answer ?? ''}`) };
      }
      case 'goal.done':
        return { title: 'LIMINAL OS · goal complete', body: short(`${k.goals.get(e.data.goalId).title} (verified)`) };
      case 'goal.blocked':
        return { title: 'LIMINAL OS · goal blocked', body: short(`${k.goals.get(e.data.goalId).title}: ${e.data.entry ?? ''}`) };
      case 'goal.deadline': {
        const g = k.goals.get(e.data.goalId);
        return { title: `LIMINAL OS · deadline ${e.data.stage === 'overdue' ? 'passed' : 'tomorrow'}`, body: short(`${g.title} (${g.status})`) };
      }
      case 'goal.held':
        return { title: 'LIMINAL OS · scheduled run waiting', body: short(`${k.goals.get(e.data.goalId).title}: unattended runs need autonomy level 4. Run it yourself from Goals, or raise the level.`) };
      case 'provider.tested':
        return e.data.ok ? null : { title: 'LIMINAL OS · Claude connection failed', body: 'Open Settings to check the connection.' };
      default:
        return null;
    }
  } catch {
    return null; // the task or goal is gone; nothing to say
  }
}

module.exports = { notificationFor, inQuietHours };
