// Why agents are held, in one set of words for every screen. Safe mode holds them for this run,
// while Stop All is a saved choice that outlasts a restart, so neither is ever said for the other.
export function holdOf({ safe = false, stopped = false } = {}) {
  if (safe) return { kind: 'safe', words: 'Safe mode holds agents until the app is restarted.' + (stopped ? ' Dispatch is also stopped, so resume it after the restart.' : '') };
  if (stopped) return { kind: 'stopped', words: 'Dispatch is stopped, so agents wait until you resume it.' };
  return { kind: null, words: '' };
}
