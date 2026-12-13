// Construction stage of a project's goal (spec §14). Derived only from recorded goal and task
// state, never from time or chance. A blocked goal shows as maintenance, not as progress.
export const STAGES = ['planning', 'foundation', 'frame', 'walls', 'inspection', 'finished'];

export function stageFor(goal) {
  if (!goal || goal.status === 'cancelled') return null;
  const steps = (goal.tasks ?? []).filter((t) => t.purpose === 'step');
  const done = steps.filter((t) => t.status === 'done').length;
  const progress = steps.length ? done / steps.length : 0;
  const built = progress === 0 ? 'foundation' : progress < 0.5 ? 'frame' : progress < 1 ? 'walls' : 'inspection';
  const count = steps.length ? `${done}/${steps.length} STEPS` : '';
  switch (goal.status) {
    case 'draft': return { stage: 'planning', sub: 'NOT STARTED', progress: 0 };
    case 'planning': return { stage: 'planning', sub: 'PLANNING', progress: 0 };
    case 'active': return { stage: built, sub: count, progress };
    case 'verifying': return { stage: 'inspection', sub: 'INSPECTION', progress: 1 };
    case 'done': return { stage: 'finished', sub: 'COMPLETE · VERIFIED', progress: 1 };
    case 'blocked': return { stage: steps.length ? built : 'planning', sub: 'BLOCKED · NEEDS REPLAN', progress, maintenance: true };
    default: return null;
  }
}

// The goal a project's site shows: the most recently updated one that is not cancelled.
export function siteGoal(goals, projectId) {
  return goals.filter((g) => g.project_id === projectId && g.status !== 'cancelled')
    .sort((a, b) => b.updated_at - a.updated_at)[0] ?? null;
}
