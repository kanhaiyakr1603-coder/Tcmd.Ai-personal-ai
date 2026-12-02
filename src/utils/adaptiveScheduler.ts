import type {
  ScheduleOptimizationResult,
  ScheduleSlot,
  Task,
  TaskPriority,
} from '../types/sonal.ts';

export const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  MOST_IMP: 5,
  IMP: 4,
  MID: 3,
  LESS: 2,
  LEAST: 1,
};

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr || '0', 10);
  const m = Number.parseInt(mStr || '0', 10);
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface AdaptiveOptions {
  tasks: Task[];
  currentTime: string; // HH:MM (e.g., actual wake-up or current time)
  plannedWakeTime: string; // HH:MM
  sleepTime: string; // HH:MM
  breakMinutes?: number;
}

interface WorkingTask {
  task: Task;
  allocatedMinutes: number;
  minUsefulMinutes: number;
  skipped: boolean;
  skipReason?: string;
  adjustmentNote?: string;
}

function getMinimumUsefulDuration(task: Task): number {
  switch (task.priority) {
    case 'MOST_IMP':
      return Math.min(task.estimatedMinutes, Math.max(20, Math.round(task.estimatedMinutes * 0.75)));
    case 'IMP':
      return Math.min(task.estimatedMinutes, Math.max(20, Math.round(task.estimatedMinutes * 0.65)));
    case 'MID':
      return Math.min(task.estimatedMinutes, Math.max(15, Math.round(task.estimatedMinutes * 0.5)));
    case 'LESS':
      return Math.min(task.estimatedMinutes, Math.max(10, Math.floor(task.estimatedMinutes * 0.4)));
    case 'LEAST':
      return 0;
  }
}

export function buildOriginalSchedule(tasks: Task[], breakMinutes = 10): ScheduleSlot[] {
  const sorted = [...tasks].sort((a, b) => {
    const tDiff = parseTimeToMinutes(a.preferredStartTime) - parseTimeToMinutes(b.preferredStartTime);
    if (tDiff !== 0) return tDiff;
    return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  });

  const slots: ScheduleSlot[] = [];
  let cursor = sorted.length > 0 ? parseTimeToMinutes(sorted[0].preferredStartTime) : 6 * 60;

  for (const task of sorted) {
    const preferred = parseTimeToMinutes(task.preferredStartTime);
    const start = Math.max(cursor, preferred);
    const end = start + task.estimatedMinutes;
    slots.push({
      id: `orig-${task.id}`,
      taskId: task.id,
      title: task.name,
      category: task.category,
      priority: task.priority,
      startTime: formatMinutesToTime(start),
      endTime: formatMinutesToTime(end),
      durationMinutes: task.estimatedMinutes,
      originalDurationMinutes: task.estimatedMinutes,
      type: 'task',
      status: task.status === 'completed' ? 'completed' : task.status === 'active' ? 'active' : 'scheduled',
    });
    cursor = end;
    if (task.estimatedMinutes >= 60) {
      slots.push({
        id: `orig-brk-${task.id}`,
        title: 'Recovery Break',
        category: 'Break',
        startTime: formatMinutesToTime(cursor),
        endTime: formatMinutesToTime(cursor + breakMinutes),
        durationMinutes: breakMinutes,
        type: 'break',
        status: 'scheduled',
      });
      cursor += breakMinutes;
    }
  }

  return slots;
}

/**
 * Priority-aware Adaptive Routine Optimizer
 * Enforces: MOST_IMP > IMP > MID > LESS > LEAST
 * - Never blindly reduces all tasks by the same percentage
 * - First skips LEAST tasks (keeps them intact as 'skipped', never deletes or marks completed)
 * - Compresses LESS tasks to < 50% of original duration when constrained
 * - Selectively trims MID tasks, then small reasonable trims on IMP
 * - Protects MOST_IMP tasks maximally, warning with realistic alternatives if still over budget
 */
export function optimizeAdaptiveSchedule(options: AdaptiveOptions): ScheduleOptimizationResult {
  const breakMinutes = options.breakMinutes ?? 10;
  const startMin = parseTimeToMinutes(options.currentTime);
  const plannedWakeMin = parseTimeToMinutes(options.plannedWakeTime);
  const sleepMinRaw = parseTimeToMinutes(options.sleepTime);
  const sleepMin = sleepMinRaw <= startMin ? startMin : sleepMinRaw;

  // Reserve wind-down buffer (30 min before sleep) and realistic meal windows if span is long
  const rawRemaining = Math.max(0, sleepMin - startMin);
  const windDownBuffer = rawRemaining > 60 ? 30 : 0;
  const mealOverhead = rawRemaining >= 480 ? 60 : rawRemaining >= 240 ? 30 : 0;
  const availableWorkAndBreak = Math.max(0, rawRemaining - windDownBuffer - mealOverhead);

  const originalSlots = buildOriginalSchedule(options.tasks, breakMinutes);
  const completedTasks = options.tasks.filter((t) => t.status === 'completed');
  const activeOrPending = options.tasks.filter((t) => t.status !== 'completed');

  const isLateStart = startMin - plannedWakeMin >= 45;

  const working: WorkingTask[] = activeOrPending.map((task) => ({
    task,
    allocatedMinutes: task.estimatedMinutes,
    minUsefulMinutes: getMinimumUsefulDuration(task),
    skipped: false,
  }));

  const calcRequiredMinutes = (items: WorkingTask[]) => {
    const active = items.filter((w) => !w.skipped);
    const taskSum = active.reduce((acc, w) => acc + w.allocatedMinutes, 0);
    const breaks = active.filter((w) => w.allocatedMinutes >= 50).length * breakMinutes;
    return taskSum + breaks;
  };

  const explanations: string[] = [];
  const warnings: string[] = [];

  if (isLateStart) {
    const lostMin = startMin - plannedWakeMin;
    explanations.push(
      `Started at ${options.currentTime} (${lostMin} min after planned ${options.plannedWakeTime}); rebuilt the remaining ${Math.floor(availableWorkAndBreak / 60)}h ${availableWorkAndBreak % 60}m window around your sleep target (${options.sleepTime}).`
    );
  }

  const isConstrained = isLateStart || calcRequiredMinutes(working) > availableWorkAndBreak;

  // Step 1: If constrained, skip LEAST tasks first (never delete or mark completed)
  if (isConstrained) {
    for (const w of working) {
      if (w.task.priority === 'LEAST') {
        w.skipped = true;
        w.allocatedMinutes = 0;
        w.skipReason = 'Skipped LEAST-priority activity to protect core academic and health commitments.';
        explanations.push(`Skipped "${w.task.name}" (LEAST) — preserved in task list for tomorrow.`);
      }
    }
  }

  // Step 2: Enforce LESS < 50% rule whenever the day is constrained
  if (isConstrained) {
    for (const w of working) {
      if (!w.skipped && w.task.priority === 'LESS') {
        const capped = Math.max(10, Math.floor(w.task.estimatedMinutes * 0.4));
        if (capped < w.task.estimatedMinutes) {
          w.allocatedMinutes = capped;
          w.adjustmentNote = `Reduced from ${w.task.estimatedMinutes}m to ${capped}m (<50% LESS-priority cap).`;
          explanations.push(
            `Compressed "${w.task.name}" (LESS) from ${w.task.estimatedMinutes} min to ${capped} min (<50% allocation).`
          );
        }
      }
    }
  }

  // Step 3: If still over capacity, skip LESS tasks
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    for (const w of working) {
      if (!w.skipped && w.task.priority === 'LESS') {
        w.skipped = true;
        w.allocatedMinutes = 0;
        w.skipReason = 'Time budget remained tight after compression; deferred LESS-priority task.';
        explanations.push(`Deferred "${w.task.name}" (LESS) to free time for higher priorities.`);
      }
    }
  }

  // Step 4: Trim MID tasks proportionally down to their minimum useful duration
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    const midItems = working.filter((w) => !w.skipped && w.task.priority === 'MID');
    for (const w of midItems) {
      if (calcRequiredMinutes(working) <= availableWorkAndBreak) break;
      const deficit = calcRequiredMinutes(working) - availableWorkAndBreak;
      const maxTrim = Math.max(0, w.allocatedMinutes - w.minUsefulMinutes);
      const trim = Math.min(maxTrim, deficit);
      if (trim > 0) {
        w.allocatedMinutes -= trim;
        w.adjustmentNote = `Trimmed from ${w.task.estimatedMinutes}m to ${w.allocatedMinutes}m to protect IMP & MOST_IMP work.`;
        explanations.push(`Reduced "${w.task.name}" (MID) from ${w.task.estimatedMinutes} min to ${w.allocatedMinutes} min.`);
      }
    }
  }

  // Step 5: If still over budget, skip MID tasks
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    for (const w of working) {
      if (!w.skipped && w.task.priority === 'MID') {
        w.skipped = true;
        w.allocatedMinutes = 0;
        w.skipReason = 'Insufficient time left today; postponed MID-priority task to protect MOST_IMP & IMP tasks.';
        explanations.push(`Postponed "${w.task.name}" (MID) so essential work stays intact.`);
      }
    }
  }

  // Step 6: Make small reasonable reductions (up to 25%) to IMP tasks
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    const impItems = working.filter((w) => !w.skipped && w.task.priority === 'IMP');
    for (const w of impItems) {
      if (calcRequiredMinutes(working) <= availableWorkAndBreak) break;
      const deficit = calcRequiredMinutes(working) - availableWorkAndBreak;
      const maxTrim = Math.max(0, w.allocatedMinutes - w.minUsefulMinutes);
      const trim = Math.min(maxTrim, deficit);
      if (trim > 0) {
        w.allocatedMinutes -= trim;
        w.adjustmentNote = `Lightly trimmed from ${w.task.estimatedMinutes}m to ${w.allocatedMinutes}m while preserving core target.`;
        explanations.push(`Trimmed "${w.task.name}" (IMP) modestly from ${w.task.estimatedMinutes} min to ${w.allocatedMinutes} min.`);
      }
    }
  }

  // Step 7: If still over budget, defer IMP before touching MOST_IMP
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    const impItems = working
      .filter((w) => !w.skipped && w.task.priority === 'IMP')
      .sort((a, b) => (a.task.deadline ? 1 : 0) - (b.task.deadline ? 1 : 0));
    for (const w of impItems) {
      if (calcRequiredMinutes(working) <= availableWorkAndBreak) break;
      w.skipped = true;
      w.allocatedMinutes = 0;
      w.skipReason = 'Deferred IMP task because remaining hours could only sustain MOST_IMP commitments.';
      explanations.push(`Deferred "${w.task.name}" (IMP) to tomorrow to protect MOST_IMP commitments.`);
    }
  }

  // Step 8: Protect MOST_IMP maximally; only trim minimally if physically impossible to fit
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    const mostImpItems = working.filter((w) => !w.skipped && w.task.priority === 'MOST_IMP');
    for (const w of mostImpItems) {
      if (calcRequiredMinutes(working) <= availableWorkAndBreak) break;
      const deficit = calcRequiredMinutes(working) - availableWorkAndBreak;
      const maxTrim = Math.max(0, w.allocatedMinutes - w.minUsefulMinutes);
      const trim = Math.min(maxTrim, deficit);
      if (trim > 0) {
        w.allocatedMinutes -= trim;
        w.adjustmentNote = `Protected MOST_IMP core; focused sprint of ${w.allocatedMinutes}m (down from ${w.task.estimatedMinutes}m).`;
        explanations.push(`Converted "${w.task.name}" (MOST_IMP) into a focused ${w.allocatedMinutes}-min sprint.`);
      }
    }
  }

  // Step 9: If MOST_IMP still exceeds physical remaining time, warn with realistic alternative
  if (calcRequiredMinutes(working) > availableWorkAndBreak) {
    const mostImpItems = working
      .filter((w) => !w.skipped && w.task.priority === 'MOST_IMP')
      .sort((a, b) => (a.task.deadline ? 1 : 0) - (b.task.deadline ? 1 : 0));
    for (const w of mostImpItems) {
      if (calcRequiredMinutes(working) <= availableWorkAndBreak) break;
      w.skipped = true;
      w.allocatedMinutes = 0;
      w.skipReason = 'Remaining day before sleep is physically shorter than all MOST_IMP tasks combined.';
      warnings.push(
        `"${w.task.name}" (MOST_IMP) cannot realistically fit before ${options.sleepTime}. Alternative: schedule a 30-minute high-yield starter block at ${options.plannedWakeTime} tomorrow.`
      );
    }
  }

  // Build non-overlapping chronological schedule
  // Order scheduled tasks by priority (MOST_IMP first, with deadlines first), then preferred start time
  const scheduledWorking = working
    .filter((w) => !w.skipped && w.allocatedMinutes > 0)
    .sort((a, b) => {
      const pDiff = PRIORITY_WEIGHT[b.task.priority] - PRIORITY_WEIGHT[a.task.priority];
      if (pDiff !== 0) return pDiff;
      const dA = a.task.deadline ? parseTimeToMinutes(a.task.deadline) : 24 * 60;
      const dB = b.task.deadline ? parseTimeToMinutes(b.task.deadline) : 24 * 60;
      if (dA !== dB) return dA - dB;
      return parseTimeToMinutes(a.task.preferredStartTime) - parseTimeToMinutes(b.task.preferredStartTime);
    });

  const updatedSlots: ScheduleSlot[] = [];

  // Keep already-completed tasks as completed entries for today's record
  for (const doneTask of completedTasks) {
    const s = parseTimeToMinutes(doneTask.preferredStartTime);
    updatedSlots.push({
      id: `done-${doneTask.id}`,
      taskId: doneTask.id,
      title: doneTask.name,
      category: doneTask.category,
      priority: doneTask.priority,
      startTime: formatMinutesToTime(s),
      endTime: formatMinutesToTime(s + (doneTask.actualMinutes || doneTask.estimatedMinutes)),
      durationMinutes: doneTask.actualMinutes || doneTask.estimatedMinutes,
      originalDurationMinutes: doneTask.estimatedMinutes,
      type: 'task',
      status: 'completed',
    });
  }

  let cursor = startMin;
  let continuousWork = 0;
  let mealInserted = false;

  for (let i = 0; i < scheduledWorking.length; i++) {
    const item = scheduledWorking[i];

    // Insert a natural lunch/dinner block if crossing 13:00 or 19:30 with room to spare
    if (!mealInserted && mealOverhead > 0 && ((cursor >= 12 * 60 + 45 && cursor <= 14 * 60) || (cursor >= 19 * 60 && cursor <= 20 * 60 + 30))) {
      const mealDuration = 30;
      if (cursor + mealDuration + item.allocatedMinutes <= sleepMin - windDownBuffer) {
        updatedSlots.push({
          id: `meal-${cursor}`,
          title: cursor < 16 * 60 ? 'Nutritious Lunch & Reset' : 'Light Dinner & Hydration',
          category: 'Nutrition',
          startTime: formatMinutesToTime(cursor),
          endTime: formatMinutesToTime(cursor + mealDuration),
          durationMinutes: mealDuration,
          type: 'meal',
          status: 'scheduled',
        });
        cursor += mealDuration;
        continuousWork = 0;
        mealInserted = true;
      }
    }

    const start = cursor;
    const end = Math.min(sleepMin, start + item.allocatedMinutes);
    const actualAlloc = Math.max(0, end - start);
    if (actualAlloc <= 0) continue;

    const isReduced = actualAlloc < item.task.estimatedMinutes;

    updatedSlots.push({
      id: `opt-${item.task.id}`,
      taskId: item.task.id,
      title: item.task.name,
      category: item.task.category,
      priority: item.task.priority,
      startTime: formatMinutesToTime(start),
      endTime: formatMinutesToTime(end),
      durationMinutes: actualAlloc,
      originalDurationMinutes: item.task.estimatedMinutes,
      type: 'task',
      status: isReduced ? 'reduced' : item.task.status === 'active' ? 'active' : 'scheduled',
      adjustmentNote: item.adjustmentNote,
    });

    cursor = end;
    continuousWork += actualAlloc;

    // Insert short break if continuous work >= 50m and another task follows with time remaining
    if (continuousWork >= 50 && i < scheduledWorking.length - 1 && cursor + breakMinutes <= sleepMin - windDownBuffer) {
      updatedSlots.push({
        id: `brk-${i}-${cursor}`,
        title: 'Eye Rest, Water & Stretch Break',
        category: 'Break',
        startTime: formatMinutesToTime(cursor),
        endTime: formatMinutesToTime(cursor + breakMinutes),
        durationMinutes: breakMinutes,
        type: 'break',
        status: 'scheduled',
      });
      cursor += breakMinutes;
      continuousWork = 0;
    }
  }

  // Add sleep anchor at the end
  if (sleepMin > startMin) {
    updatedSlots.push({
      id: 'slot-sleep-anchor',
      title: 'Sleep & Overnight Recovery',
      category: 'Health',
      startTime: options.sleepTime,
      endTime: options.plannedWakeTime,
      durationMinutes: 420,
      type: 'sleep',
      status: 'scheduled',
    });
  }

  const skippedTasks = working
    .filter((w) => w.skipped)
    .map((w) => ({
      taskId: w.task.id,
      name: w.task.name,
      priority: w.task.priority,
      originalMinutes: w.task.estimatedMinutes,
      reason: w.skipReason || 'Deferred to protect high-priority work.',
    }));

  const protectedMostImp = scheduledWorking.filter((w) => w.task.priority === 'MOST_IMP').length;
  const totalMostImp = activeOrPending.filter((t) => t.priority === 'MOST_IMP').length;

  const summary =
    explanations.length === 0
      ? `Your schedule fits cleanly in the remaining ${Math.floor(availableWorkAndBreak / 60)}h ${availableWorkAndBreak % 60}m window with all ${totalMostImp} MOST_IMP tasks intact.`
      : `Protected ${protectedMostImp}/${totalMostImp} MOST_IMP tasks, rescheduled ${scheduledWorking.length} active blocks without overlaps, and deferred ${skippedTasks.length} lower-priority item(s).`;

  return {
    generatedAt: new Date().toISOString(),
    effectiveStartTime: options.currentTime,
    sleepTime: options.sleepTime,
    remainingAvailableMinutes: availableWorkAndBreak,
    originalSlots,
    updatedSlots,
    skippedTasks,
    explanations,
    warnings,
    summary,
  };
}
