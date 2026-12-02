import type { PersonalMemory, SonalAppState } from '../types/sonal.ts';

/**
 * Pure deterministic Personal Memory Processor.
 * Extracts verifiable, evidence-backed long-term and temporary memories from
 * historical database records without fabricating patterns.
 */
export function extractPersonalMemories(state: SonalAppState): PersonalMemory[] {
  const now = new Date().toISOString();
  const candidates: PersonalMemory[] = [];

  // 1. Realistic Task Duration Pattern (Planned vs Actual)
  const completedHistory = state.taskHistory.filter(
    (h) => h.eventType === 'completed' && h.plannedMinutes > 0 && h.actualMinutes > 0
  );
  if (completedHistory.length >= 2) {
    const byCategory = new Map<string, { planned: number; actual: number; count: number }>();
    for (const h of completedHistory) {
      const prev = byCategory.get(h.category) || { planned: 0, actual: 0, count: 0 };
      byCategory.set(h.category, {
        planned: prev.planned + h.plannedMinutes,
        actual: prev.actual + h.actualMinutes,
        count: prev.count + 1,
      });
    }
    for (const [category, stats] of byCategory.entries()) {
      if (stats.count < 2) continue;
      const ratio = stats.actual / stats.planned;
      const avgPlanned = Math.round(stats.planned / stats.count);
      const avgActual = Math.round(stats.actual / stats.count);
      const pctDiff = Math.round((ratio - 1) * 100);
      const direction =
        pctDiff > 8
          ? `takes ~${pctDiff}% longer than planned`
          : pctDiff < -8
            ? `finishes ~${Math.abs(pctDiff)}% faster than planned`
            : 'closely matches your planned estimate';
      candidates.push({
        id: `mem-auto-dur-${category.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        category: 'duration',
        title: `${category} Task Duration Pattern`,
        content: `Across ${stats.count} completed ${category} sessions, tasks average ${avgActual}m vs ${avgPlanned}m planned (${direction}).`,
        memoryScope: stats.count >= 3 ? 'long_term' : 'temporary',
        confidence: Math.min(0.95, 0.55 + stats.count * 0.08),
        evidenceCount: stats.count,
        source: 'auto_extracted',
        pinned: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // 2. Procrastination / Frequently Postponed Activities
  const postponedTasks = state.tasks.filter((t) => t.postponeCount >= 2);
  const postponeHistoryCounts = new Map<string, number>();
  for (const h of state.taskHistory) {
    if (h.eventType === 'postponed' || h.eventType === 'skipped') {
      postponeHistoryCounts.set(h.taskName, (postponeHistoryCounts.get(h.taskName) || 0) + 1);
    }
  }
  const topPostponed = postponedTasks.sort((a, b) => b.postponeCount - a.postponeCount)[0];
  if (topPostponed) {
    const totalEvents = Math.max(topPostponed.postponeCount, postponeHistoryCounts.get(topPostponed.name) || 0);
    candidates.push({
      id: `mem-auto-procrast-${topPostponed.id.slice(0, 24)}`,
      category: 'procrastination',
      title: `Postponement Signal: ${topPostponed.name}`,
      content: `"${topPostponed.name}" (${topPostponed.priority}) has been postponed ${totalEvents} times. Scheduling it earlier or splitting into 30m blocks improves completion odds.`,
      memoryScope: totalEvents >= 3 ? 'long_term' : 'temporary',
      confidence: Math.min(0.92, 0.55 + totalEvents * 0.1),
      evidenceCount: totalEvents,
      source: 'auto_extracted',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 3. Peak Productivity & Preferred Study Window
  if (state.analyticsHistory.length >= 3) {
    const earlyDays = state.analyticsHistory.filter((d) => d.wakeUpHour <= 6.75);
    const lateDays = state.analyticsHistory.filter((d) => d.wakeUpHour > 6.75);
    if (earlyDays.length >= 2 && lateDays.length >= 1) {
      const earlyAvg = Math.round(
        earlyDays.reduce((s, d) => s + d.productivityScore, 0) / earlyDays.length
      );
      const lateAvg = Math.round(
        lateDays.reduce((s, d) => s + d.productivityScore, 0) / lateDays.length
      );
      candidates.push({
        id: 'mem-auto-wake-productivity',
        category: 'productivity',
        title: 'Early Wake-Up Productivity Correlation',
        content: `On days waking at or before 06:45 (${earlyDays.length} days), your productivity averaged ${earlyAvg}% vs ${lateAvg}% on later mornings (${lateDays.length} days).`,
        memoryScope: 'long_term',
        confidence: Math.min(0.93, 0.6 + state.analyticsHistory.length * 0.04),
        evidenceCount: state.analyticsHistory.length,
        source: 'auto_extracted',
        pinned: true,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // 4. Common Distractions
  const distractingApps = state.appLimits
    .filter((a) => a.category !== 'Study' && a.usedTodayMinutes > 0)
    .sort((a, b) => b.usedTodayMinutes - a.usedTodayMinutes);
  if (distractingApps.length > 0) {
    const top = distractingApps[0];
    const ratio = Math.round((top.usedTodayMinutes / Math.max(1, top.dailyLimitMinutes)) * 100);
    candidates.push({
      id: `mem-auto-distraction-${top.appName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      category: 'distraction',
      title: `Primary Screen-Time Distraction: ${top.appName}`,
      content: `${top.appName} is currently your highest non-study app at ${top.usedTodayMinutes}m/${top.dailyLimitMinutes}m (${ratio}% of daily cap).`,
      memoryScope: ratio >= 80 ? 'long_term' : 'temporary',
      confidence: 0.82,
      evidenceCount: Math.max(1, top.weeklyMinutes.filter((m) => m > 0).length),
      source: 'auto_extracted',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 5. Learning Difficulty / Revision Areas
  const weakChapters: string[] = [];
  let quizAttempts = 0;
  let quizWrong = 0;
  for (const path of state.learningPaths) {
    for (const sub of path.subjects) {
      for (const ch of sub.chapters) {
        const attempted = ch.practiceQuestions.filter((q) => q.userAttempt);
        const wrong = attempted.filter((q) => q.isCorrect === false);
        quizAttempts += attempted.length;
        quizWrong += wrong.length;
        const doneChecklist = ch.checklist.filter((c) => c.done).length;
        if (wrong.length > 0 || (ch.checklist.length > 0 && doneChecklist / ch.checklist.length < 0.4)) {
          weakChapters.push(`${sub.name}: ${ch.title}`);
        }
      }
    }
  }
  if (weakChapters.length > 0) {
    candidates.push({
      id: 'mem-auto-learning-revision',
      category: 'learning',
      title: 'Chapters Requiring Targeted Revision',
      content: `${weakChapters.slice(0, 2).join('; ')} show incomplete mastery${
        quizAttempts > 0 ? ` (${quizWrong}/${quizAttempts} recent practice mistakes)` : ''
      }.`,
      memoryScope: 'temporary',
      confidence: quizAttempts > 0 ? 0.85 : 0.7,
      evidenceCount: Math.max(1, quizAttempts + weakChapters.length),
      source: 'auto_extracted',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 6. Sleep & Wake-Up Changes Learned From Audit Log
  const wakeChanges = state.auditLogs.filter(
    (log) => log.entityType === 'settings' && (log.field === 'wakeUpTime' || log.field === 'sleepTime')
  );
  if (wakeChanges.length > 0) {
    const latest = wakeChanges[0];
    candidates.push({
      id: 'mem-auto-sleep-shift',
      category: 'sleep',
      title: 'Sleep / Wake Schedule Shift Detected',
      content: `${latest.summary}. Sonal will adapt morning block timing around ${state.settings.wakeUpTime}–${state.settings.sleepTime}.`,
      memoryScope: wakeChanges.length >= 2 ? 'long_term' : 'temporary',
      confidence: 0.9,
      evidenceCount: wakeChanges.length,
      source: 'audit_learned',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  // 7. Health & Food Preferences
  candidates.push({
    id: 'mem-auto-diet-pref',
    category: 'preference',
    title: 'Dietary & Hydration Profile',
    content: `Prefers ${state.health.dietaryPreference.toUpperCase()} student meals${
      state.health.allergies.length > 0 ? ` avoiding ${state.health.allergies.join(', ')}` : ' with no recorded allergies'
    }; daily hydration target is ${state.health.waterTargetGlasses} glasses.`,
    memoryScope: 'long_term',
    confidence: 0.95,
    evidenceCount: 1 + state.health.allergies.length,
    source: 'auto_extracted',
    pinned: false,
    createdAt: now,
    updatedAt: now,
  });

  // 8. Goal Progress Momentum
  const activeGoals = state.goals.filter((g) => g.status === 'active');
  if (activeGoals.length > 0) {
    const avgProgress = Math.round(
      activeGoals.reduce((sum, g) => sum + g.progressPercent, 0) / activeGoals.length
    );
    candidates.push({
      id: 'mem-auto-goal-momentum',
      category: 'goal',
      title: 'Active Goal Trajectory',
      content: `Tracking ${activeGoals.length} active goal(s) averaging ${avgProgress}% completion, led by "${activeGoals[0].title}".`,
      memoryScope: 'long_term',
      confidence: 0.88,
      evidenceCount: activeGoals.length,
      source: 'auto_extracted',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Merge non-destructively with existing memories: preserve user edits, pins, and user_entered memories
  const existingMap = new Map(state.personalMemories.map((m) => [m.id, m]));
  const merged: PersonalMemory[] = [];

  for (const m of state.personalMemories) {
    if (m.source === 'user_entered') {
      merged.push(m);
    }
  }

  for (const cand of candidates) {
    const prev = existingMap.get(cand.id);
    if (prev) {
      merged.push({
        ...cand,
        pinned: prev.pinned,
        memoryScope: prev.memoryScope === 'long_term' ? 'long_term' : cand.memoryScope,
        createdAt: prev.createdAt,
        updatedAt: now,
      });
    } else {
      merged.push(cand);
    }
  }

  // Retain any previous auto-memories that are pinned so we never silently erase pinned insights
  const mergedIds = new Set(merged.map((m) => m.id));
  for (const prev of state.personalMemories) {
    if (!mergedIds.has(prev.id) && prev.pinned) {
      merged.push(prev);
    }
  }

  return merged.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.confidence - a.confidence);
}
