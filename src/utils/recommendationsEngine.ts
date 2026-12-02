import type {
  PersonalMemory,
  PredictionRecord,
  SonalAppState,
} from '../types/sonal.ts';

export type RecommendationPillar = 'better_schedules' | 'better_estimates' | 'smarter_suggestions';

export interface PersonalizedRecommendation {
  id: string;
  pillar: RecommendationPillar;
  title: string;
  description: string;
  evidence: string;
  confidence: number;
  actionType: 'apply_duration' | 'optimize_schedule' | 'apply_break' | 'focus_revision' | 'split_task';
  actionLabel: string;
  targetTaskId?: string;
  suggestedMinutes?: number;
  suggestedBreakMinutes?: number;
}

/**
 * Tier 4: Personalized Recommendations Engine.
 * Transforms Database records + AI Learning Engine memories & predictions into
 * concrete, actionable recommendations across:
 *   1. Better Schedules
 *   2. Better Estimates
 *   3. Smarter Suggestions
 * Never fabricates data: every recommendation requires explicit historical evidence.
 */
export function generatePersonalizedRecommendations(
  state: SonalAppState,
  memories: PersonalMemory[] = state.personalMemories,
  predictions: PredictionRecord[] = state.predictions
): PersonalizedRecommendation[] {
  if (!state.privacyConsents.consentAnalytics) {
    return [];
  }

  const recs: PersonalizedRecommendation[] = [];

  // 1. BETTER ESTIMATES — compare measured actual vs planned durations per category
  const completedHistory = state.taskHistory.filter(
    (h) => h.eventType === 'completed' && h.plannedMinutes > 0 && h.actualMinutes > 0
  );
  if (completedHistory.length >= 2) {
    const ratioByCat = new Map<string, { sumRatio: number; count: number }>();
    for (const h of completedHistory) {
      const prev = ratioByCat.get(h.category) || { sumRatio: 0, count: 0 };
      ratioByCat.set(h.category, {
        sumRatio: prev.sumRatio + h.actualMinutes / h.plannedMinutes,
        count: prev.count + 1,
      });
    }
    const overallRatio =
      completedHistory.reduce((s, h) => s + h.actualMinutes / h.plannedMinutes, 0) /
      completedHistory.length;

    const candidateTask = state.tasks.find(
      (t) => t.status === 'pending' || t.status === 'active'
    );
    if (candidateTask) {
      const catStats = ratioByCat.get(candidateTask.category);
      const effectiveRatio = catStats && catStats.count >= 2 ? catStats.sumRatio / catStats.count : overallRatio;
      const sampleCount = catStats && catStats.count >= 2 ? catStats.count : completedHistory.length;
      const suggestedMinutes = Math.max(
        15,
        Math.min(240, Math.round((candidateTask.estimatedMinutes * effectiveRatio) / 5) * 5)
      );
      if (Math.abs(suggestedMinutes - candidateTask.estimatedMinutes) >= 5) {
        recs.push({
          id: `rec-est-${candidateTask.id}`,
          pillar: 'better_estimates',
          title: `Adjust estimate for "${candidateTask.name}"`,
          description: `Update planned time from ${candidateTask.estimatedMinutes}m to ${suggestedMinutes}m so your timetable reflects your real pace.`,
          evidence: `Based on ${sampleCount} completed session(s) averaging ${effectiveRatio.toFixed(2)}x planned duration.`,
          confidence: Math.min(0.92, Number((0.6 + sampleCount * 0.07).toFixed(2))),
          actionType: 'apply_duration',
          actionLabel: `Set to ${suggestedMinutes}m`,
          targetTaskId: candidateTask.id,
          suggestedMinutes,
        });
      }
    }
  }

  // 2. BETTER SCHEDULES — routine overload or peak study window alignment
  const openTasks = state.tasks.filter((t) => t.status !== 'completed' && t.status !== 'skipped');
  const openMinutes = openTasks.reduce((s, t) => s + t.estimatedMinutes, 0);
  const overloadPred = predictions.find((p) => p.category === 'routine_risk' && p.outcome === 'pending');
  if (overloadPred || openMinutes >= 210) {
    recs.push({
      id: 'rec-sched-optimize',
      pillar: 'better_schedules',
      title: 'Protect MOST_IMP blocks with an adaptive rebalance',
      description: `You have ${openMinutes}m of open tasks remaining. Run an adaptive rebalance to preserve MOST_IMP priorities while trimming lower-priority overflow.`,
      evidence: overloadPred?.evidenceSummary || `${openTasks.length} pending tasks totaling ${openMinutes}m.`,
      confidence: overloadPred?.confidence ?? 0.78,
      actionType: 'optimize_schedule',
      actionLabel: 'Optimize Schedule Now',
    });
  }

  const breakPred = predictions.find((p) => p.category === 'break_cadence' && p.outcome === 'pending');
  const interruptedFocus = state.focusHistory.filter((f) => !f.completed || f.overrideUsed).length;
  if (breakPred && interruptedFocus > 0 && state.settings.breakMinutes < 15) {
    const nextBreak = Math.min(15, state.settings.breakMinutes + 5);
    recs.push({
      id: 'rec-sched-break',
      pillar: 'better_schedules',
      title: `Increase recovery breaks to ${nextBreak} minutes`,
      description: `Adding ${nextBreak - state.settings.breakMinutes}m to your break interval helps prevent mid-session focus drop-offs.`,
      evidence: breakPred.evidenceSummary,
      confidence: breakPred.confidence,
      actionType: 'apply_break',
      actionLabel: `Use ${nextBreak}m Breaks`,
      suggestedBreakMinutes: nextBreak,
    });
  }

  // 3. SMARTER SUGGESTIONS — procrastination split & targeted revision
  const postponedTask = state.tasks
    .filter((t) => t.status !== 'completed' && t.postponeCount >= 1)
    .sort((a, b) => b.postponeCount - a.postponeCount)[0];
  if (postponedTask) {
    const starterMinutes = Math.max(15, Math.min(30, Math.round(postponedTask.estimatedMinutes / 2)));
    recs.push({
      id: `rec-sug-split-${postponedTask.id}`,
      pillar: 'smarter_suggestions',
      title: `Break inertia on "${postponedTask.name}"`,
      description: `This task was postponed ${postponedTask.postponeCount} time(s). Start with a focused ${starterMinutes}-minute starter block to eliminate procrastination friction.`,
      evidence: `Recorded ${postponedTask.postponeCount} deferral(s) in task history.`,
      confidence: Math.min(0.9, Number((0.65 + postponedTask.postponeCount * 0.08).toFixed(2))),
      actionType: 'split_task',
      actionLabel: `Shrink Starter to ${starterMinutes}m`,
      targetTaskId: postponedTask.id,
      suggestedMinutes: starterMinutes,
    });
  }

  const revisionPred = predictions.find((p) => p.category === 'revision_need' && p.outcome === 'pending');
  const revisionMem = memories.find((m) => m.category === 'learning');
  if (revisionPred || revisionMem) {
    recs.push({
      id: 'rec-sug-revision',
      pillar: 'smarter_suggestions',
      title: revisionPred?.title || 'Schedule a targeted spaced-revision sprint',
      description:
        revisionPred?.predictionText ||
        revisionMem?.content ||
        'Review chapters with incomplete checklists before moving to new topics.',
      evidence: revisionPred?.evidenceSummary || `Derived from ${revisionMem?.evidenceCount || 1} learning record(s).`,
      confidence: revisionPred?.confidence ?? revisionMem?.confidence ?? 0.74,
      actionType: 'focus_revision',
      actionLabel: 'Open AI Learning',
    });
  }

  return recs;
}
