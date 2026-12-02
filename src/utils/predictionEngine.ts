import type { FeedbackCorrection, PredictionRecord, SonalAppState } from '../types/sonal.ts';

export interface PredictionAccuracyMetrics {
  totalPredictions: number;
  evaluatedCount: number;
  accurateCount: number;
  partialCount: number;
  inaccurateCount: number;
  accuracyPercent: number | null;
}

/**
 * Calibrates confidence based on historical user feedback and prior prediction accuracy.
 */
function getFeedbackCalibrationDelta(
  category: PredictionRecord['category'],
  existingPredictions: PredictionRecord[],
  feedbackLog: FeedbackCorrection[]
): number {
  const sameCat = existingPredictions.filter((p) => p.category === category && p.outcome !== 'pending');
  let delta = 0;
  for (const p of sameCat) {
    if (p.outcome === 'accurate') delta += 0.04;
    else if (p.outcome === 'inaccurate') delta -= 0.07;
  }
  const rejectedRecs = feedbackLog.filter((f) => f.verdict === 'rejected').length;
  const acceptedRecs = feedbackLog.filter((f) => f.verdict === 'accepted').length;
  delta += Math.min(0.06, acceptedRecs * 0.01) - Math.min(0.08, rejectedRecs * 0.02);
  return Math.max(-0.2, Math.min(0.15, delta));
}

/**
 * Generates concrete, evidence-based predictions from historical records.
 * Every prediction cites exact historical evidence; uncertain predictions lower confidence explicitly.
 */
export function generateEvidenceBasedPredictions(state: SonalAppState): PredictionRecord[] {
  const now = new Date().toISOString();
  const generated: PredictionRecord[] = [];
  const existing = state.predictions;
  const feedback = state.feedbackLog;

  const clampConfidence = (base: number, cat: PredictionRecord['category']) =>
    Number(Math.max(0.35, Math.min(0.95, base + getFeedbackCalibrationDelta(cat, existing, feedback))).toFixed(2));

  // 1. Realistic Task Completion Time Prediction
  const completedHistory = state.taskHistory.filter(
    (h) => h.eventType === 'completed' && h.plannedMinutes > 0 && h.actualMinutes > 0
  );
  const nextPending = state.tasks.find((t) => t.status === 'pending' || t.status === 'active');
  if (completedHistory.length >= 2 && nextPending) {
    const sameCat = completedHistory.filter((h) => h.category === nextPending.category);
    const sample = sameCat.length >= 2 ? sameCat : completedHistory;
    const avgRatio =
      sample.reduce((sum, h) => sum + h.actualMinutes / Math.max(1, h.plannedMinutes), 0) / sample.length;
    const predictedMin = Math.max(10, Math.round(nextPending.estimatedMinutes * avgRatio));
    generated.push({
      id: `pred-dur-${nextPending.id.slice(0, 24)}`,
      category: 'task_duration',
      title: `Realistic Duration: ${nextPending.name}`,
      predictionText: `Based on ${sample.length} past completed session(s), "${nextPending.name}" (planned ${nextPending.estimatedMinutes}m) will likely take around ${predictedMin} minutes.`,
      evidenceSummary: `Measured average actual/planned ratio is ${avgRatio.toFixed(2)}x across ${sample.length} logged completion(s).`,
      confidence: clampConfidence(Math.min(0.88, 0.55 + sample.length * 0.07), 'task_duration'),
      predictedValue: `${predictedMin} min`,
      outcome: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 2. Most Productive Study Hours Recommendation
  if (state.analyticsHistory.length >= 3) {
    const sortedDays = [...state.analyticsHistory].sort((a, b) => b.productivityScore - a.productivityScore);
    const bestDays = sortedDays.slice(0, 3);
    const avgBestWake = bestDays.reduce((s, d) => s + d.wakeUpHour, 0) / bestDays.length;
    const windowStart = avgBestWake <= 6.75 ? state.settings.preferredStudyStart : '09:30';
    const windowEnd = state.settings.preferredStudyEnd;
    generated.push({
      id: 'pred-study-window',
      category: 'study_window',
      title: 'Optimal Deep-Study Window',
      predictionText: `Your highest-scoring days align with starting focused study around ${windowStart}–${windowEnd}. Schedule MOST_IMP coding or exam prep inside this window.`,
      evidenceSummary: `Top ${bestDays.length} days averaged ${Math.round(
        bestDays.reduce((s, d) => s + d.productivityScore, 0) / bestDays.length
      )}% productivity with average wake-up at ${avgBestWake.toFixed(1)}h.`,
      confidence: clampConfidence(0.78, 'study_window'),
      predictedValue: `${windowStart}–${windowEnd}`,
      outcome: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 3. Routine Struggle / Overload Risk Prediction
  const pendingMostImp = state.tasks.filter(
    (t) => t.priority === 'MOST_IMP' && t.status !== 'completed' && t.status !== 'skipped'
  );
  const remainingMinutes = state.tasks
    .filter((t) => t.status !== 'completed' && t.status !== 'skipped')
    .reduce((sum, t) => sum + t.estimatedMinutes, 0);
  if (remainingMinutes >= 210 || pendingMostImp.length >= 3) {
    generated.push({
      id: 'pred-routine-overload',
      category: 'routine_risk',
      title: 'Routine Completion Risk Forecast',
      predictionText: `With ${remainingMinutes}m of pending work (${pendingMostImp.length} MOST_IMP blocks), late afternoon fatigue may compress LESS/LEAST tasks unless lower priorities are trimmed proactively.`,
      evidenceSummary: `Current pending workload is ${remainingMinutes}m across ${state.tasks.filter((t) => t.status !== 'completed').length} open tasks.`,
      confidence: clampConfidence(0.74, 'routine_risk'),
      predictedValue: 'Protect MOST_IMP & trim LESS/LEAST',
      outcome: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 4. Procrastination Risk Prediction
  const postponed = state.tasks
    .filter((t) => t.status !== 'completed' && t.postponeCount >= 1)
    .sort((a, b) => b.postponeCount - a.postponeCount)[0];
  if (postponed) {
    generated.push({
      id: `pred-procrast-${postponed.id.slice(0, 24)}`,
      category: 'procrastination',
      title: `Procrastination Risk: ${postponed.name}`,
      predictionText: `"${postponed.name}" has already been postponed ${postponed.postponeCount} time(s). Breaking the first step into a 15-minute starter sprint reduces deferral risk.`,
      evidenceSummary: `Observed ${postponed.postponeCount} postponement event(s) on this task.`,
      confidence: clampConfidence(Math.min(0.88, 0.6 + postponed.postponeCount * 0.08), 'procrastination'),
      predictedValue: 'High deferral risk unless split',
      outcome: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 5. Break Cadence Prediction from Focus History
  if (state.focusHistory.length >= 2) {
    const interrupted = state.focusHistory.filter((f) => !f.completed || f.overrideUsed);
    const avgCompleted = Math.round(
      state.focusHistory.reduce((s, f) => s + f.completedMinutes, 0) / state.focusHistory.length
    );
    const recommendedBreak = interrupted.length > 0 ? Math.max(10, state.settings.breakMinutes) : state.settings.breakMinutes;
    generated.push({
      id: 'pred-break-cadence',
      category: 'break_cadence',
      title: 'Recommended Focus-Break Cadence',
      predictionText: `Your sustainable focus block averages ~${avgCompleted}m. Taking a ${recommendedBreak}-minute water & eye-rest break after each ${Math.min(60, Math.max(25, avgCompleted))}m sprint minimizes mid-session drop-offs.`,
      evidenceSummary: `Derived from ${state.focusHistory.length} logged focus session(s) (${interrupted.length} interrupted).`,
      confidence: clampConfidence(0.76, 'break_cadence'),
      predictedValue: `${Math.min(60, Math.max(25, avgCompleted))}m focus / ${recommendedBreak}m break`,
      outcome: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  // 6. Revision Priority Prediction
  for (const path of state.learningPaths) {
    for (const sub of path.subjects) {
      for (const ch of sub.chapters) {
        const doneCount = ch.checklist.filter((c) => c.done).length;
        const pct = ch.checklist.length > 0 ? Math.round((doneCount / ch.checklist.length) * 100) : 0;
        const mistakes = ch.practiceQuestions.filter((q) => q.isCorrect === false).length;
        if (mistakes > 0 || pct < 50) {
          generated.push({
            id: `pred-rev-${ch.id.slice(0, 24)}`,
            category: 'revision_need',
            title: `Revision Needed: ${sub.name}`,
            predictionText: `"${ch.title}" in ${sub.name} is at ${pct}% checklist completion${
              mistakes > 0 ? ` with ${mistakes} missed practice question(s)` : ''
            }. A 25-minute spaced revision block within 48 hours will improve retention.`,
            evidenceSummary: `Chapter checklist ${doneCount}/${ch.checklist.length} done; ${mistakes} recorded quiz error(s).`,
            confidence: clampConfidence(mistakes > 0 ? 0.86 : 0.71, 'revision_need'),
            predictedValue: `25m revision on ${ch.title}`,
            outcome: 'pending',
            createdAt: now,
            updatedAt: now,
          });
          break;
        }
      }
      if (generated.some((g) => g.category === 'revision_need')) break;
    }
    if (generated.some((g) => g.category === 'revision_need')) break;
  }

  // 7. Habit Shift Detection from Audit Logs
  const recentSettingAudit = state.auditLogs.find(
    (a) => a.entityType === 'settings' && (a.field === 'wakeUpTime' || a.field === 'sleepTime' || a.field === 'breakMinutes')
  );
  if (recentSettingAudit) {
    generated.push({
      id: `pred-habit-${recentSettingAudit.id.slice(0, 20)}`,
      category: 'habit_shift',
      title: 'Habit Shift Adjustment',
      predictionText: `Detected change: ${recentSettingAudit.summary}. Expect 3–5 days of routine recalibration before morning completion rates stabilize.`,
      evidenceSummary: `Logged via ${recentSettingAudit.changeSource} on ${recentSettingAudit.timestamp.slice(0, 10)}.`,
      confidence: clampConfidence(0.8, 'habit_shift'),
      predictedValue: '3–5 day adaptation window',
      outcome: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  }

  // Preserve ALL already-evaluated predictions (never overwrite historical accuracy records!)
  const evaluated = existing.filter((p) => p.outcome !== 'pending');
  const existingPendingIds = new Set(evaluated.map((p) => p.id));
  const merged = [
    ...generated.filter((g) => !existingPendingIds.has(g.id)),
    ...evaluated,
  ];

  return merged.slice(0, 40);
}

/**
 * Computes measurable prediction accuracy metrics from evaluated predictions.
 */
export function computePredictionAccuracy(predictions: PredictionRecord[]): PredictionAccuracyMetrics {
  const evaluated = predictions.filter((p) => p.outcome !== 'pending');
  const accurateCount = evaluated.filter((p) => p.outcome === 'accurate').length;
  const partialCount = evaluated.filter((p) => p.outcome === 'partially_accurate').length;
  const inaccurateCount = evaluated.filter((p) => p.outcome === 'inaccurate').length;

  const accuracyPercent =
    evaluated.length > 0
      ? Math.round(((accurateCount + partialCount * 0.5) / evaluated.length) * 100)
      : null;

  return {
    totalPredictions: predictions.length,
    evaluatedCount: evaluated.length,
    accurateCount,
    partialCount,
    inaccurateCount,
    accuracyPercent,
  };
}
