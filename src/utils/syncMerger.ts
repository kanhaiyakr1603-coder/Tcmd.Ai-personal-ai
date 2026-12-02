import type { SonalAppState } from '../types/sonal';

function mergeByIdPreserveOrder<T extends { id: string }>(
  primary: T[],
  secondary: T[],
  sortByTimestamp?: (item: T) => number
): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of primary) {
    if (item?.id) map.set(item.id, item);
  }
  const merged = Array.from(map.values());
  if (sortByTimestamp) {
    merged.sort((a, b) => sortByTimestamp(b) - sortByTimestamp(a));
  }
  return merged;
}

function parseIsoMs(iso?: string): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Safely merges concurrent edits from two devices (local pending edits vs newer server snapshot)
 * without duplicating records or silently discarding append-only histories or newly added items.
 */
export function mergeWorkspacesSafely(
  localState: SonalAppState,
  serverState: SonalAppState
): SonalAppState {
  // Merge tasks: keep items from both devices; if same ID exists, prefer completed state or local edit
  const taskMap = new Map(serverState.tasks.map((t) => [t.id, t]));
  for (const lt of localState.tasks) {
    const st = taskMap.get(lt.id);
    if (!st) {
      taskMap.set(lt.id, lt);
    } else if (st.status === 'completed' && lt.status !== 'completed') {
      taskMap.set(lt.id, st);
    } else {
      taskMap.set(lt.id, lt);
    }
  }

  // Merge habits: preserve habits from both devices and union completedDates so no check-ins are lost
  const habitMap = new Map((serverState.habits || []).map((h) => [h.id, h]));
  for (const lh of localState.habits || []) {
    const sh = habitMap.get(lh.id);
    if (!sh) {
      habitMap.set(lh.id, lh);
    } else {
      const mergedDates = Array.from(new Set([...(sh.completedDates || []), ...(lh.completedDates || [])])).sort();
      const useLocalMeta = parseIsoMs(lh.updatedAt) >= parseIsoMs(sh.updatedAt);
      habitMap.set(lh.id, {
        ...(useLocalMeta ? lh : sh),
        completedDates: mergedDates,
      });
    }
  }

  return {
    ...serverState,
    ...localState,
    schemaVersion: Math.max(localState.schemaVersion || 2, serverState.schemaVersion || 2),
    tasks: Array.from(taskMap.values()),
    habits: Array.from(habitMap.values()),
    taskHistory: mergeByIdPreserveOrder(localState.taskHistory, serverState.taskHistory, (x) =>
      parseIsoMs(x.timestamp)
    ).slice(0, 250),
    scheduleHistory: mergeByIdPreserveOrder(localState.scheduleHistory, serverState.scheduleHistory, (x) =>
      parseIsoMs(x.timestamp)
    ).slice(0, 100),
    focusHistory: mergeByIdPreserveOrder(localState.focusHistory, serverState.focusHistory, (x) =>
      parseIsoMs(x.startedAt)
    ).slice(0, 150),
    goals: mergeByIdPreserveOrder(localState.goals, serverState.goals),
    personalMemories: mergeByIdPreserveOrder(localState.personalMemories, serverState.personalMemories, (x) =>
      parseIsoMs(x.updatedAt)
    ),
    predictions: mergeByIdPreserveOrder(localState.predictions, serverState.predictions, (x) =>
      parseIsoMs(x.updatedAt)
    ),
    chatHistory: mergeByIdPreserveOrder(localState.chatHistory, serverState.chatHistory, (x) =>
      parseIsoMs(x.timestamp)
    )
      .reverse()
      .slice(-80),
    voiceHistory: mergeByIdPreserveOrder(localState.voiceHistory, serverState.voiceHistory, (x) =>
      parseIsoMs(x.timestamp)
    ).slice(0, 60),
    feedbackLog: mergeByIdPreserveOrder(localState.feedbackLog, serverState.feedbackLog, (x) =>
      parseIsoMs(x.timestamp)
    ).slice(0, 150),
    auditLogs: mergeByIdPreserveOrder(localState.auditLogs, serverState.auditLogs, (x) =>
      parseIsoMs(x.timestamp)
    ).slice(0, 250),
    learningPaths: mergeByIdPreserveOrder(localState.learningPaths, serverState.learningPaths),
    locations: mergeByIdPreserveOrder(localState.locations, serverState.locations),
    appLimits: mergeByIdPreserveOrder(localState.appLimits, serverState.appLimits),
    streakDays: Math.max(localState.streakDays || 1, serverState.streakDays || 1),
    lastUpdated: new Date().toISOString(),
  };
}
