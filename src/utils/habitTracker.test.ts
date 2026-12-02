import assert from 'node:assert/strict';
import test from 'node:test';
import type { HabitRecord } from '../types/sonal.ts';
import {
  buildDailyHabitTrend,
  calculateHabitStreak,
  computeHabitDashboardSummary,
  formatRecurrenceLabel,
  getRecentDateKeys,
  isHabitScheduledOnDate,
  shiftDateKey,
  toggleHabitCompletion,
} from './habitTracker.ts';

function makeHabit(overrides: Partial<HabitRecord> = {}): HabitRecord {
  return {
    id: 'hab-test',
    name: 'Daily DSA',
    category: 'Coding',
    recurrence: 'daily',
    color: 'navy',
    completedDates: [],
    createdAt: '2026-11-01T06:00:00.000Z',
    updatedAt: '2026-11-01T06:00:00.000Z',
    ...overrides,
  };
}

test('calculateHabitStreak computes consecutive daily streaks and preserves active streak before today check-in', () => {
  // Reference date: 2026-11-28 (Saturday)
  const ref = '2026-11-28';

  // Completed today + past 3 days => streak 4
  const habitTodayDone = makeHabit({
    completedDates: ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28'],
  });
  const statsDone = calculateHabitStreak(habitTodayDone, ref);
  assert.equal(statsDone.currentStreak, 4);
  assert.equal(statsDone.longestStreak, 4);
  assert.equal(statsDone.completedToday, true);

  // Not yet completed today, but completed yesterday + 2 prior days => active streak still 3
  const habitPendingToday = makeHabit({
    completedDates: ['2026-11-25', '2026-11-26', '2026-11-27'],
  });
  const statsPending = calculateHabitStreak(habitPendingToday, ref);
  assert.equal(statsPending.currentStreak, 3);
  assert.equal(statsPending.longestStreak, 3);
  assert.equal(statsPending.completedToday, false);

  // Missed yesterday => current streak resets to 0, longest streak preserved from earlier run
  const habitBroken = makeHabit({
    completedDates: ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-25'],
  });
  const statsBroken = calculateHabitStreak(habitBroken, ref);
  assert.equal(statsBroken.currentStreak, 0);
  assert.equal(statsBroken.longestStreak, 5);
});

test('weekday and custom-day habits do not break streaks on non-scheduled days', () => {
  // 2026-11-23 Mon, 24 Tue, 25 Wed, 26 Thu, 27 Fri, 28 Sat, 29 Sun, 30 Mon
  const weekdayHabit = makeHabit({
    recurrence: 'weekdays',
    completedDates: ['2026-11-26', '2026-11-27', '2026-11-30'], // Thu, Fri, next Mon (skipped Sat/Sun)
  });

  assert.equal(isHabitScheduledOnDate(weekdayHabit, '2026-11-28'), false); // Saturday
  assert.equal(isHabitScheduledOnDate(weekdayHabit, '2026-11-29'), false); // Sunday
  assert.equal(isHabitScheduledOnDate(weekdayHabit, '2026-11-30'), true); // Monday

  const stats = calculateHabitStreak(weekdayHabit, '2026-11-30');
  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.longestStreak, 3);

  // Custom Mon/Wed/Fri (1, 3, 5)
  const customHabit = makeHabit({
    recurrence: 'custom',
    customDays: [1, 3, 5],
    completedDates: ['2026-11-23', '2026-11-25', '2026-11-27'], // Mon, Wed, Fri
  });
  assert.equal(formatRecurrenceLabel(customHabit), 'Mon · Wed · Fri');
  const customStats = calculateHabitStreak(customHabit, '2026-11-28'); // Saturday (unscheduled)
  assert.equal(customStats.currentStreak, 3);
  assert.equal(customStats.longestStreak, 3);
});

test('toggleHabitCompletion adds and removes date keys cleanly without duplicates', () => {
  const initial = makeHabit({ completedDates: ['2026-11-26', '2026-11-27', '2026-11-27'] });
  const added = toggleHabitCompletion(initial, '2026-11-28', '2026-11-28T08:00:00.000Z');
  assert.deepEqual(added.completedDates, ['2026-11-26', '2026-11-27', '2026-11-28']);
  assert.equal(added.updatedAt, '2026-11-28T08:00:00.000Z');

  const removed = toggleHabitCompletion(added, '2026-11-27', '2026-11-28T09:00:00.000Z');
  assert.deepEqual(removed.completedDates, ['2026-11-26', '2026-11-28']);
});

test('buildDailyHabitTrend and computeHabitDashboardSummary handle populated and empty habit sets', () => {
  const ref = '2026-11-28'; // Saturday
  const recent = getRecentDateKeys(7, ref);
  assert.equal(recent.length, 7);
  assert.equal(recent[0], shiftDateKey(ref, -6));
  assert.equal(recent[6], ref);

  // Empty edge case
  const emptySummary = computeHabitDashboardSummary([], ref);
  assert.equal(emptySummary.activeHabitCount, 0);
  assert.equal(emptySummary.todayRatePct, 0);
  assert.equal(emptySummary.bestActiveHabitName, null);

  // Populated case: 1 daily habit + 1 weekday habit on Saturday
  const h1 = makeHabit({
    id: 'h1',
    name: 'Morning Hydration',
    recurrence: 'daily',
    completedDates: ['2026-11-26', '2026-11-27', '2026-11-28'],
  });
  const h2 = makeHabit({
    id: 'h2',
    name: 'GATE PYQ Sprint',
    recurrence: 'weekdays',
    completedDates: ['2026-11-25', '2026-11-26', '2026-11-27'],
  });

  const summary = computeHabitDashboardSummary([h1, h2], ref);
  assert.equal(summary.activeHabitCount, 2);
  assert.equal(summary.dueTodayCount, 1); // Only h1 is scheduled on Saturday
  assert.equal(summary.completedTodayCount, 1);
  assert.equal(summary.todayRatePct, 100);
  assert.equal(summary.bestActiveStreak, 3);
  assert.equal(summary.totalCheckIns, 6);

  const trend = buildDailyHabitTrend([h1, h2], 3, ref);
  assert.equal(trend.length, 3);
  // 2026-11-26 Thu: 2 scheduled, 2 completed => 100%
  assert.equal(trend[0].completionPct, 100);
  // 2026-11-28 Sat: 1 scheduled, 1 completed => 100%
  assert.equal(trend[2].isToday, true);
  assert.equal(trend[2].scheduledCount, 1);
  assert.equal(trend[2].completedCount, 1);
});
