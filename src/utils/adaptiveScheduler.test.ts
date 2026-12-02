import test from 'node:test';
import assert from 'node:assert/strict';
import {
  optimizeAdaptiveSchedule,
  parseTimeToMinutes,
} from './adaptiveScheduler';
import { Task } from '../types/sonal';

function makeTask(partial: Partial<Task> & Pick<Task, 'id' | 'name' | 'priority' | 'estimatedMinutes'>): Task {
  return {
    description: '',
    category: 'Study',
    actualMinutes: 0,
    preferredStartTime: '08:00',
    recurrence: 'daily',
    notes: '',
    timerEnabled: true,
    status: 'pending',
    subtasks: [],
    createdAt: '2026-11-25T06:00:00.000Z',
    postponeCount: 0,
    ...partial,
  };
}

test('late wake-up protects MOST_IMP, compresses LESS to <50%, and skips LEAST without deleting', () => {
  const tasks: Task[] = [
    makeTask({ id: 't1', name: 'DSA – Solve 2 questions', priority: 'MOST_IMP', estimatedMinutes: 60, preferredStartTime: '07:00' }),
    makeTask({ id: 't2', name: 'GATE preparation', priority: 'MOST_IMP', estimatedMinutes: 90, preferredStartTime: '09:00' }),
    makeTask({ id: 't3', name: 'Shirshasana', priority: 'MOST_IMP', estimatedMinutes: 30, preferredStartTime: '06:30' }),
    makeTask({ id: 't4', name: 'DSA – Additional practice', priority: 'IMP', estimatedMinutes: 75, preferredStartTime: '14:00' }),
    makeTask({ id: 't5', name: 'Linear Algebra notes', priority: 'MID', estimatedMinutes: 45, preferredStartTime: '16:00' }),
    makeTask({ id: 't6', name: 'Organize desk', priority: 'LESS', estimatedMinutes: 40, preferredStartTime: '18:00' }),
    makeTask({ id: 't7', name: 'Tech newsletters', priority: 'LEAST', estimatedMinutes: 30, preferredStartTime: '20:00' }),
  ];

  // Woke up at 11:00 instead of 06:00, sleep at 23:00
  const result = optimizeAdaptiveSchedule({
    tasks,
    currentTime: '11:00',
    plannedWakeTime: '06:00',
    sleepTime: '23:00',
    breakMinutes: 10,
  });

  // LEAST must be skipped (not deleted, not marked completed)
  assert.ok(result.skippedTasks.some((s) => s.taskId === 't7'));
  assert.equal(result.updatedSlots.some((s) => s.taskId === 't7'), false);

  // LESS must receive strictly less than half of original 40 min (< 20 min) or be skipped
  const lessSlot = result.updatedSlots.find((s) => s.taskId === 't6');
  if (lessSlot) {
    assert.ok(lessSlot.durationMinutes < 20, `Expected LESS < 20 min, got ${lessSlot.durationMinutes}`);
  }

  // All 3 MOST_IMP tasks must be preserved at full duration
  for (const id of ['t1', 't2', 't3']) {
    const slot = result.updatedSlots.find((s) => s.taskId === id);
    assert.ok(slot, `MOST_IMP task ${id} should be scheduled`);
    const orig = tasks.find((t) => t.id === id)!;
    assert.equal(slot.durationMinutes, orig.estimatedMinutes);
  }

  // Zero overlapping slots among scheduled task/break/meal blocks
  const timedSlots = result.updatedSlots.filter((s) => s.type !== 'sleep' && s.status !== 'completed');
  for (let i = 1; i < timedSlots.length; i++) {
    const prevEnd = parseTimeToMinutes(timedSlots[i - 1].endTime);
    const currStart = parseTimeToMinutes(timedSlots[i].startTime);
    assert.ok(currStart >= prevEnd, `Overlap detected between ${timedSlots[i - 1].title} and ${timedSlots[i].title}`);
  }

  assert.ok(result.explanations.length > 0);
});

test('severe time crunch warns with realistic alternative when MOST_IMP cannot fit', () => {
  const tasks: Task[] = [
    makeTask({ id: 'm1', name: 'GATE Full Mock', priority: 'MOST_IMP', estimatedMinutes: 180, preferredStartTime: '10:00' }),
    makeTask({ id: 'm2', name: 'DSA Contest', priority: 'MOST_IMP', estimatedMinutes: 120, preferredStartTime: '15:00' }),
    makeTask({ id: 'l1', name: 'Casual reading', priority: 'LEAST', estimatedMinutes: 30, preferredStartTime: '21:00' }),
  ];

  // Very late start: 20:30 with 23:00 sleep (only ~120 min workable)
  const result = optimizeAdaptiveSchedule({
    tasks,
    currentTime: '20:30',
    plannedWakeTime: '06:00',
    sleepTime: '23:00',
  });

  assert.ok(result.skippedTasks.some((s) => s.taskId === 'l1'));
  assert.ok(result.warnings.length >= 1, 'Should warn when a MOST_IMP task cannot fit');
});
